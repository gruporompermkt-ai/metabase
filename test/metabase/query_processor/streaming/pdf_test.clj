(ns metabase.query-processor.streaming.pdf-test
  (:require
   [clojure.string :as str]
   [clojure.test :refer :all]
   [metabase.query-processor.streaming.test-util :as streaming.test-util]
   [metabase.test :as mt]))

(deftest pdf-export-renders-all-results-as-searchable-text-test
  (let [{:keys [pages text]}
        (streaming.test-util/process-query-basic-streaming
         :pdf
         (mt/mbql-query venues
           {:fields   [$name $category_id->categories.name]
            :order-by [[:asc $id]]
            :limit    5}))]
    (is (pos? pages))
    (is (str/includes? text "Name"))
    (is (str/includes? text "Red Medicine"))
    (is (str/includes? text "Brite Spot Family Restaurant"))))

(deftest pdf-export-paginates-long-tables-and-repeats-headers-test
  (let [{:keys [pages text]}
        (streaming.test-util/process-query-basic-streaming
         :pdf
         (mt/mbql-query venues
           {:fields   [$name $category_id]
            :order-by [[:asc $id]]}))]
    (is (> pages 1))
    (is (= pages (count (re-seq #"Name" text))))))
