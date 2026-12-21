import type { RefObject } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { t } from "ttag";

import { ColorInput } from "metabase/common/components/ColorInput";
import {
  ActionIcon,
  Button,
  Divider,
  Group,
  Icon,
  Paper,
  Popover,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "metabase/ui";
import { SAVING_DOM_IMAGE_HIDDEN_CLASS } from "metabase/visualizations/lib/save-chart-image";

import S from "./TableAutoScrollControls.module.css";
import type {
  TableAutoScrollDirection,
  TableAutoScrollSpeed,
} from "./use-table-auto-scroll";

const SPEED_VALUES: TableAutoScrollSpeed[] = [
  "slow",
  "normal",
  "fast",
  "very-fast",
];
const DIRECTION_VALUES: TableAutoScrollDirection[] = ["bounce", "down"];
const PAUSE_VALUES = [0, 2000, 3000, 5000];
const APPEARANCE_STORAGE_KEY = "metabase-table-auto-scroll-appearance";

interface PresentationAppearance {
  backgroundColor: string;
  fontFamily: string;
  fontSize: string;
  logoUrl: string;
  textColor: string;
}

const DEFAULT_APPEARANCE: PresentationAppearance = {
  backgroundColor: "",
  fontFamily: "Lato",
  fontSize: "16",
  logoUrl: "",
  textColor: "",
};

const loadAppearance = (): PresentationAppearance => {
  if (typeof window === "undefined") {
    return DEFAULT_APPEARANCE;
  }
  try {
    const stored = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : null;
    if (parsed == null || typeof parsed !== "object") {
      return DEFAULT_APPEARANCE;
    }
    const readString = (key: keyof PresentationAppearance) => {
      const value: unknown = Reflect.get(parsed, key);
      return typeof value === "string" ? value : DEFAULT_APPEARANCE[key];
    };
    return {
      backgroundColor: readString("backgroundColor"),
      fontFamily: readString("fontFamily"),
      fontSize: readString("fontSize"),
      logoUrl: readString("logoUrl"),
      textColor: readString("textColor"),
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
};

const isSpeed = (value: string): value is TableAutoScrollSpeed =>
  SPEED_VALUES.some((speed) => speed === value);

const isDirection = (value: string): value is TableAutoScrollDirection =>
  DIRECTION_VALUES.some((direction) => direction === value);

interface HeaderButtonProps {
  isActive: boolean;
  isPaused: boolean;
  onClick: () => void;
}

interface HeaderSettingsProps {
  direction: TableAutoScrollDirection;
  pauseAtEnds: number;
  speed: TableAutoScrollSpeed;
  onDirectionChange: (direction: TableAutoScrollDirection) => void;
  onPauseAtEndsChange: (pause: number) => void;
  onSpeedChange: (speed: TableAutoScrollSpeed) => void;
}

const getSpeedOptions = () => [
  { value: "slow", label: t`Slow` },
  { value: "normal", label: t`Normal` },
  { value: "fast", label: t`Fast` },
  { value: "very-fast", label: t`Very fast` },
];
const getDirectionOptions = () => [
  { value: "bounce", label: t`Down and up` },
  { value: "down", label: t`Down, then restart` },
];
const getPauseOptions = () => [
  { value: "0", label: t`No pause` },
  { value: "2000", label: t`2 seconds` },
  { value: "3000", label: t`3 seconds` },
  { value: "5000", label: t`5 seconds` },
];

export function TableAutoScrollHeaderButton({
  isActive,
  isPaused,
  onClick,
}: HeaderButtonProps) {
  const label = isActive
    ? isPaused
      ? t`Continue presentation`
      : t`Pause presentation`
    : t`Presentation`;

  return (
    <Tooltip label={label}>
      <Button
        className={SAVING_DOM_IMAGE_HIDDEN_CLASS}
        data-testid="table-auto-scroll-button"
        size="compact-sm"
        variant={isActive ? "filled" : "subtle"}
        aria-label={label}
        leftSection={<Icon name={isActive && !isPaused ? "pause" : "play"} />}
        onClick={onClick}
      >
        {t`Presentation`}
      </Button>
    </Tooltip>
  );
}

export function TableAutoScrollHeaderSettings({
  direction,
  pauseAtEnds,
  speed,
  onDirectionChange,
  onPauseAtEndsChange,
  onSpeedChange,
}: HeaderSettingsProps) {
  const speedOptions = getSpeedOptions();
  const directionOptions = getDirectionOptions();
  const pauseOptions = getPauseOptions();

  return (
    <Popover position="bottom-end" shadow="md" withinPortal={false}>
      <Popover.Target>
        <Tooltip label={t`Presentation settings`}>
          <ActionIcon
            aria-label={t`Presentation settings`}
            data-testid="table-auto-scroll-header-settings"
            variant="subtle"
          >
            <Icon name="gear" />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown className={S.settings}>
        <Stack gap="sm">
          <Text fw={700}>{t`Presentation settings`}</Text>
          <Select
            allowDeselect={false}
            comboboxProps={{ withinPortal: false }}
            data={speedOptions}
            label={t`Speed`}
            value={speed}
            onChange={(value) => {
              if (value && isSpeed(value)) {
                onSpeedChange(value);
              }
            }}
          />
          <Select
            allowDeselect={false}
            comboboxProps={{ withinPortal: false }}
            data={directionOptions}
            label={t`Direction`}
            value={direction}
            onChange={(value) => {
              if (value && isDirection(value)) {
                onDirectionChange(value);
              }
            }}
          />
          <Select
            allowDeselect={false}
            comboboxProps={{ withinPortal: false }}
            data={pauseOptions}
            label={t`Pause at the ends`}
            value={String(pauseAtEnds)}
            onChange={(value) => {
              const pause = value == null ? NaN : Number(value);
              if (PAUSE_VALUES.includes(pause)) {
                onPauseAtEndsChange(pause);
              }
            }}
          />
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

interface ControlsProps {
  direction: TableAutoScrollDirection;
  isPaused: boolean;
  pauseAtEnds: number;
  presentationRootRef: RefObject<HTMLDivElement | null>;
  speed: TableAutoScrollSpeed;
  onDirectionChange: (direction: TableAutoScrollDirection) => void;
  onPauseAtEndsChange: (pause: number) => void;
  onSpeedChange: (speed: TableAutoScrollSpeed) => void;
  onStop: () => void;
  onTogglePaused: () => void;
}

export function TableAutoScrollControls({
  direction,
  isPaused,
  pauseAtEnds,
  presentationRootRef,
  speed,
  onDirectionChange,
  onPauseAtEndsChange,
  onSpeedChange,
  onStop,
  onTogglePaused,
}: ControlsProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [appearance, setAppearance] =
    useState<PresentationAppearance>(loadAppearance);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        APPEARANCE_STORAGE_KEY,
        JSON.stringify(appearance),
      );
    } catch {
      // Presentation settings still work when browser storage is unavailable.
    }
  }, [appearance]);

  useEffect(() => {
    const root = presentationRootRef.current;
    if (!root) {
      return;
    }

    if (appearance.backgroundColor) {
      root.style.setProperty(
        "--mb-color-background-page",
        appearance.backgroundColor,
      );
      root.style.setProperty(
        "--mb-color-background-primary",
        appearance.backgroundColor,
      );
      root.style.backgroundColor = appearance.backgroundColor;
    }
    if (appearance.textColor) {
      root.style.setProperty("--mb-color-text-primary", appearance.textColor);
      root.style.color = appearance.textColor;
    }
    root.style.fontFamily = appearance.fontFamily;
    root.style.fontSize = `${appearance.fontSize}px`;

    return () => {
      root.style.removeProperty("--mb-color-background-page");
      root.style.removeProperty("--mb-color-background-primary");
      root.style.removeProperty("--mb-color-text-primary");
      root.style.removeProperty("background-color");
      root.style.removeProperty("color");
      root.style.removeProperty("font-family");
      root.style.removeProperty("font-size");
    };
  }, [appearance, presentationRootRef]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(
        document.fullscreenElement === presentationRootRef.current,
      );
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    handleFullscreenChange();
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, [presentationRootRef]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement === presentationRootRef.current) {
      void document.exitFullscreen();
    } else if (presentationRootRef.current?.requestFullscreen) {
      void presentationRootRef.current.requestFullscreen();
    }
  }, [presentationRootRef]);

  const fontOptions = useMemo(
    () => [
      { value: "Lato", label: "Lato" },
      { value: "Arial", label: "Arial" },
      { value: "Georgia", label: "Georgia" },
      { value: "system-ui", label: t`System` },
      { value: "monospace", label: t`Monospace` },
    ],
    [],
  );
  const fontSizeOptions = useMemo(
    () => [
      { value: "14", label: "14 px" },
      { value: "16", label: "16 px" },
      { value: "18", label: "18 px" },
      { value: "20", label: "20 px" },
      { value: "24", label: "24 px" },
    ],
    [],
  );
  const speedOptions = getSpeedOptions();
  const directionOptions = getDirectionOptions();
  const pauseOptions = getPauseOptions();

  return (
    <>
      {appearance.logoUrl && (
        <img
          className={S.logo}
          src={appearance.logoUrl}
          alt={t`Company logo`}
        />
      )}
      <Paper
        className={`${S.controls} ${SAVING_DOM_IMAGE_HIDDEN_CLASS}`}
        data-testid="table-auto-scroll-controls"
        p="xs"
        radius="md"
        shadow="md"
      >
        <Group gap="xs" wrap="nowrap">
          <Tooltip label={isPaused ? t`Continue` : t`Pause`}>
            <ActionIcon
              aria-label={isPaused ? t`Continue` : t`Pause`}
              variant="filled"
              onClick={onTogglePaused}
            >
              <Icon name={isPaused ? "play" : "pause"} />
            </ActionIcon>
          </Tooltip>

          <Text fw={700} size="sm">
            {isPaused ? t`Paused` : t`Auto scroll`}
          </Text>

          <Popover position="top" shadow="md" withinPortal={false}>
            <Popover.Target>
              <Tooltip label={t`Auto scroll settings`}>
                <ActionIcon
                  aria-label={t`Auto scroll settings`}
                  variant="subtle"
                >
                  <Icon name="gear" />
                </ActionIcon>
              </Tooltip>
            </Popover.Target>
            <Popover.Dropdown className={S.settings}>
              <Stack gap="sm">
                <Select
                  allowDeselect={false}
                  comboboxProps={{ withinPortal: false }}
                  data={speedOptions}
                  label={t`Speed`}
                  value={speed}
                  onChange={(value) => {
                    if (value && isSpeed(value)) {
                      onSpeedChange(value);
                    }
                  }}
                />
                <Select
                  allowDeselect={false}
                  comboboxProps={{ withinPortal: false }}
                  data={directionOptions}
                  label={t`Direction`}
                  value={direction}
                  onChange={(value) => {
                    if (value && isDirection(value)) {
                      onDirectionChange(value);
                    }
                  }}
                />
                <Select
                  allowDeselect={false}
                  comboboxProps={{ withinPortal: false }}
                  data={pauseOptions}
                  label={t`Pause at the ends`}
                  value={String(pauseAtEnds)}
                  onChange={(value) => {
                    const pause = value == null ? NaN : Number(value);
                    if (PAUSE_VALUES.includes(pause)) {
                      onPauseAtEndsChange(pause);
                    }
                  }}
                />
                <Divider label={t`Appearance`} />
                <Text size="xs" fw={700}>
                  {t`Background color`}
                </Text>
                <ColorInput
                  fullWidth
                  placeholder={t`Optional`}
                  value={appearance.backgroundColor}
                  onChange={(backgroundColor) =>
                    setAppearance((current) => ({
                      ...current,
                      backgroundColor: backgroundColor ?? "",
                    }))
                  }
                />
                <Text size="xs" fw={700}>
                  {t`Text color`}
                </Text>
                <ColorInput
                  fullWidth
                  placeholder={t`Optional`}
                  value={appearance.textColor}
                  onChange={(textColor) =>
                    setAppearance((current) => ({
                      ...current,
                      textColor: textColor ?? "",
                    }))
                  }
                />
                <Select
                  allowDeselect={false}
                  comboboxProps={{ withinPortal: false }}
                  data={fontOptions}
                  label={t`Font`}
                  value={appearance.fontFamily}
                  onChange={(fontFamily) => {
                    if (fontFamily) {
                      setAppearance((current) => ({ ...current, fontFamily }));
                    }
                  }}
                />
                <Select
                  allowDeselect={false}
                  comboboxProps={{ withinPortal: false }}
                  data={fontSizeOptions}
                  label={t`Font size`}
                  value={appearance.fontSize}
                  onChange={(fontSize) => {
                    if (fontSize) {
                      setAppearance((current) => ({ ...current, fontSize }));
                    }
                  }}
                />
                <TextInput
                  label={t`Company logo URL`}
                  placeholder="https://.../logo.svg"
                  value={appearance.logoUrl}
                  onChange={(event) =>
                    setAppearance((current) => ({
                      ...current,
                      logoUrl: event.currentTarget.value,
                    }))
                  }
                />
                <Button
                  size="compact-sm"
                  variant="subtle"
                  onClick={() => setAppearance(DEFAULT_APPEARANCE)}
                >
                  {t`Restore appearance defaults`}
                </Button>
              </Stack>
            </Popover.Dropdown>
          </Popover>

          <Tooltip
            label={isFullscreen ? t`Exit fullscreen` : t`Enter fullscreen`}
          >
            <ActionIcon
              aria-label={
                isFullscreen ? t`Exit fullscreen` : t`Enter fullscreen`
              }
              variant="subtle"
              onClick={toggleFullscreen}
            >
              <Icon name={isFullscreen ? "contract" : "expand"} />
            </ActionIcon>
          </Tooltip>

          <Tooltip label={t`Stop presentation`}>
            <ActionIcon
              aria-label={t`Stop presentation`}
              color="negative"
              variant="subtle"
              onClick={onStop}
            >
              <Icon name="close" />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Paper>
    </>
  );
}
