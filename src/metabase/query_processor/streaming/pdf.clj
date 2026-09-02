(ns metabase.query-processor.streaming.pdf
  "Vector PDF export for query and pivot-table results.

  Unlike dashboard PDF export, this writer renders the complete query result and is independent of the card's
  on-screen dimensions. Rows are paginated vertically, headers are repeated, and wide result sets are split into
  horizontal column bands. The first column is repeated in subsequent bands to retain row context."
  (:refer-clojure :exclude [empty? mapv some])
  (:require
   [clojure.java.io :as io]
   [clojure.string :as str]
   [medley.core :as m]
   [metabase.formatter.core :as formatter]
   [metabase.pivot.core :as pivot]
   [metabase.pivot.postprocess :as pivot.postprocess]
   [metabase.query-processor.settings :as qp.settings]
   [metabase.query-processor.streaming.common :as streaming.common]
   [metabase.query-processor.streaming.interface :as qp.si]
   [metabase.util.performance :refer [empty? mapv some]])
  (:import
   (java.awt Color)
   (java.io OutputStream)
   (org.apache.fontbox.ttf CmapLookup TTFParser)
   (org.apache.pdfbox.io RandomAccessReadBuffer)
   (org.apache.pdfbox.pdmodel PDDocument PDPage PDPageContentStream)
   (org.apache.pdfbox.pdmodel.common PDRectangle)
   (org.apache.pdfbox.pdmodel.font PDFont PDType0Font)))

(set! *warn-on-reflection* true)

(def ^:private margin 24.0)
(def ^:private font-size 8.0)
(def ^:private header-font-size 8.0)
(def ^:private row-height 17.0)
(def ^:private cell-padding 4.0)
(def ^:private min-column-width 54.0)
(def ^:private max-column-width 220.0)
(def ^:private ^Color header-color (Color. 0x45 0x4B 0x52))
(def ^:private ^Color stripe-color (Color. 0xF4 0xF6 0xF8))
(def ^:private ^Color grid-color (Color. 0xD9 0xDD 0xE3))
(def ^:private ^Color text-color (Color. 0x2E 0x33 0x38))

(defn- load-font!
  [^PDDocument doc resource]
  (let [bytes (with-open [is (io/input-stream (io/resource resource))]
                (.readAllBytes is))
        ttf   (.parse (TTFParser.) (RandomAccessReadBuffer. ^bytes bytes))]
    {:font (PDType0Font/load doc ttf true)
     :cmap (.getUnicodeCmapLookup ttf)}))

(defn- load-fonts!
  [^PDDocument doc]
  {:regular [(load-font! doc "frontend_client/app/fonts/Lato/Lato-Regular.ttf")
             (load-font! doc "fonts/pdf/NotoSans-Regular.ttf")
             (load-font! doc "fonts/pdf/NotoEmoji-Regular.ttf")]
   :bold    [(load-font! doc "frontend_client/app/fonts/Lato/lato-v16-latin-700.ttf")
             (load-font! doc "fonts/pdf/NotoSans-Bold.ttf")
             (load-font! doc "fonts/pdf/NotoEmoji-Regular.ttf")]})

(defn- normalize-text
  [value]
  (str/replace (str (or value "")) #"[\p{Cc}\p{Cf}]" " "))

(defn- covered-by
  [fonts cp]
  (some #(when (pos? (.getGlyphId ^CmapLookup (:cmap %) (int cp))) %) fonts))

(defn- font-runs
  [fonts value]
  (let [s (normalize-text value), n (.length ^String s)]
    (loop [i 0, current nil, chunk (StringBuilder.), runs []]
      (if (>= i n)
        (cond-> runs current (conj [current (.toString chunk)]))
        (let [cp       (.codePointAt ^String s i)
              physical (or (covered-by fonts cp) (covered-by fonts (int \?)))
              rendered (if (covered-by fonts cp) cp (int \?))]
          (if (identical? physical current)
            (do (.appendCodePoint chunk rendered)
                (recur (+ i (Character/charCount cp)) current chunk runs))
            (recur (+ i (Character/charCount cp))
                   physical
                   (doto (StringBuilder.) (.appendCodePoint rendered))
                   (cond-> runs current (conj [current (.toString chunk)])))))))))

(defn- text-width
  [fonts size value]
  (* (double size)
     (reduce + 0.0
             (map (fn [[physical ^String chunk]]
                    (/ (.getStringWidth ^PDFont (:font physical) chunk) 1000.0))
                  (font-runs fonts value)))))

(defmethod qp.si/stream-options :pdf
  ([_]
   (qp.si/stream-options :pdf "query_result"))
  ([_ filename-prefix]
   {:content-type              "application/pdf"
    :status                    200
    :headers                   {"Content-Disposition" (format "attachment; filename=\"%s_%s.pdf\""
                                                              (or filename-prefix "query_result")
                                                              (streaming.common/export-filename-timestamp))}
    :write-keepalive-newlines? false}))

(defn- draw-text!
  [^PDPageContentStream cs fonts size x baseline text]
  (.beginText cs)
  (.newLineAtOffset cs (float x) (float baseline))
  (doseq [[physical ^String chunk] (font-runs fonts text)]
    (.setFont cs ^PDFont (:font physical) (float size))
    (.showText cs chunk))
  (.endText cs))

(defn- fit-text
  [font size width value]
  (let [s         (str (or value ""))
        available (max 1.0 (- width (* 2 cell-padding)))]
    (if (<= (text-width font size s) available)
      s
      (loop [lo 0, hi (count s)]
        (if (>= lo hi)
          (str (subs s 0 (max 0 (dec lo))) "…")
          (let [mid  (quot (+ lo hi 1) 2)
                text (str (subs s 0 mid) "…")]
            (if (<= (text-width font size text) available)
              (recur mid hi)
              (recur lo (dec mid)))))))))

(defn- preferred-widths
  [font headers rows]
  (let [face font]
    (mapv (fn [idx header]
            (->> (cons header (map #(get % idx) (take 500 rows)))
                 (map #(text-width face font-size (str (or % ""))))
                 (reduce max 0.0)
                 (+ (* 2 cell-padding))
                 (max min-column-width)
                 (min max-column-width)))
          (range (count headers))
          headers)))

(defn- column-bands
  "Split column indexes into printable bands. Repeat the first column after the first band so row labels remain clear."
  [widths printable-width]
  (let [all-indexes (vec (range (count widths)))]
    (loop [remaining all-indexes, first-band? true, bands []]
      (if (empty? remaining)
        bands
        (let [prefix       (if first-band? [] [0])
              prefix-width (reduce + (map widths prefix))
              [selected rest-cols]
              (loop [selected [], pending remaining, used prefix-width]
                (if-let [idx (first pending)]
                  (let [w (widths idx)]
                    (if (or (empty? selected) (<= (+ used w) printable-width))
                      (recur (conj selected idx) (subvec pending 1) (+ used w))
                      [selected pending]))
                  [selected []]))]
          (recur (vec rest-cols) false (conj bands (vec (distinct (concat prefix selected))))))))))

(defn- band-widths
  [preferred indexes printable-width]
  (let [values (mapv preferred indexes)
        total  (reduce + values)]
    (if (<= total printable-width)
      values
      (mapv #(* printable-width (/ % total)) values))))

(defn- draw-cell!
  [^PDPageContentStream cs font size x y width height value]
  (.setStrokingColor cs grid-color)
  (.addRect cs (float x) (float y) (float width) (float height))
  (.stroke cs)
  (.setNonStrokingColor cs text-color)
  (draw-text! cs font size (+ x cell-padding) (+ y (/ (- height size) 2.0))
              (fit-text font size width value)))

(defn- render-page!
  [^PDDocument doc regular bold headers rows indexes widths page-number band-number band-count]
  (let [rect       (PDRectangle. (.getHeight PDRectangle/A4) (.getWidth PDRectangle/A4))
        page       (PDPage. rect)
        page-top   (- (.getHeight rect) margin)
        header-y   (- page-top row-height)]
    (.addPage doc page)
    (with-open [cs (PDPageContentStream. doc page)]
      (.setNonStrokingColor cs header-color)
      (.addRect cs (float margin) (float header-y) (float (reduce + widths)) (float row-height))
      (.fill cs)
      (loop [x margin, positions (map vector indexes widths)]
        (when-let [[idx width] (first positions)]
          (.setStrokingColor cs grid-color)
          (.addRect cs (float x) (float header-y) (float width) (float row-height))
          (.stroke cs)
          (.setNonStrokingColor cs ^Color Color/WHITE)
          (draw-text! cs bold header-font-size (+ x cell-padding) (+ header-y 4.5)
                      (fit-text bold header-font-size width (get headers idx)))
          (recur (+ x width) (next positions))))
      (doseq [[row-index row] (map-indexed vector rows)]
        (let [y (- header-y (* (inc row-index) row-height))]
          (when (odd? row-index)
            (.setNonStrokingColor cs stripe-color)
            (.addRect cs (float margin) (float y) (float (reduce + widths)) (float row-height))
            (.fill cs))
          (loop [x margin, positions (map vector indexes widths)]
            (when-let [[idx width] (first positions)]
              (draw-cell! cs regular font-size x y width row-height (get row idx))
              (recur (+ x width) (next positions))))))
      (.setNonStrokingColor cs text-color)
      (draw-text! cs regular 7.0 margin 10.0
                  (format "Page %d · columns %d/%d" page-number band-number band-count)))))

(defn- render-table!
  [^OutputStream os headers rows]
  (with-open [doc (PDDocument.)]
    (let [{:keys [regular bold]} (load-fonts! doc)
          rect            (PDRectangle. (.getHeight PDRectangle/A4) (.getWidth PDRectangle/A4))
          printable-width (- (.getWidth rect) (* 2 margin))
          rows-per-page   (max 1 (int (Math/floor (/ (- (.getHeight rect) (* 2 margin) row-height)
                                                      row-height))))
          preferred       (preferred-widths regular headers rows)
          bands           (column-bands preferred printable-width)
          pages           (for [[band-idx indexes] (map-indexed vector bands)
                                row-page (partition-all rows-per-page rows)]
                            {:band-idx band-idx, :indexes indexes, :rows row-page})]
      (doseq [[page-idx {:keys [band-idx indexes rows]}] (map-indexed vector pages)]
        (render-page! doc regular bold headers rows indexes (band-widths preferred indexes printable-width)
                      (inc page-idx) (inc band-idx) (count bands)))
      ;; An empty result still produces a useful PDF containing its headers.
      (when (empty? pages)
        (let [indexes (or (first bands) [])]
          (render-page! doc regular bold headers [] indexes (band-widths preferred indexes printable-width) 1 1 1)))
      (.save doc os))
    (.close os)))

(defmethod qp.si/streaming-results-writer :pdf
  [_ ^OutputStream os]
  (let [headers        (volatile! [])
        formatters     (volatile! [])
        rows           (volatile! (transient []))
        pivot-data     (volatile! nil)
        grouping-index (volatile! nil)]
    (reify qp.si/StreamingResultsWriter
      (begin! [_ {{:keys [ordered-cols results_timezone format-rows? pivot? pivot-export-options]
                   :or   {format-rows? true, pivot? false}} :data} viz-settings]
        (let [titles (vec (streaming.common/column-titles ordered-cols viz-settings format-rows?))
              pidx   (pivot.postprocess/pivot-grouping-index titles)]
          (vreset! grouping-index pidx)
          (vreset! formatters
                   (mapv #(formatter/create-formatter results_timezone % viz-settings format-rows?) ordered-cols))
          (if (and pivot? pivot-export-options (qp.settings/enable-pivoted-exports))
            (vreset! pivot-data {:settings viz-settings
                                 :data {:cols (vec ordered-cols), :rows (transient [])}
                                 :timezone results_timezone
                                 :format-rows? format-rows?
                                 :pivot-export-options pivot-export-options})
            (vreset! headers (vec (m/remove-nth (or pidx (count titles)) titles))))))

      (write-row! [_ row _row-num _ordered-cols {:keys [output-order]}]
        (let [ordered-row (vec (if output-order
                                 (let [row-v (vec row)] (mapv row-v output-order))
                                 row))]
          (if @pivot-data
            (vswap! pivot-data update-in [:data :rows] conj! ordered-row)
            (let [group (when @grouping-index (get ordered-row @grouping-index))]
              (when (or (nil? group) (= pivot.postprocess/non-pivot-row-group (int group)))
                (let [formatted (mapv (fn [f value] (f (streaming.common/format-value value)))
                                      @formatters ordered-row)]
                  (vswap! rows conj! (vec (m/remove-nth (or @grouping-index (count formatted)) formatted)))))))))

      (finish! [_ _]
        (if-let [{:keys [data settings timezone format-rows? pivot-export-options]} @pivot-data]
          (let [{:keys [pivot-rows pivot-cols pivot-measures]} pivot-export-options
                columns (pivot/columns-without-pivot-group (:cols data))
                fs      (formatter/make-formatters columns pivot-rows pivot-cols pivot-measures
                                                   settings timezone format-rows?)
                output  (vec (pivot.postprocess/build-pivot-output
                              (update data :rows persistent!) fs))]
            (render-table! os (vec (first output)) (vec (rest output))))
          (render-table! os @headers (persistent! @rows)))))))
