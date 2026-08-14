import type { RefObject } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { t } from "ttag";

import {
  ActionIcon,
  Button,
  Group,
  Icon,
  Paper,
  Popover,
  Select,
  Stack,
  Text,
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

const isSpeed = (value: string): value is TableAutoScrollSpeed =>
  SPEED_VALUES.some((speed) => speed === value);

const isDirection = (value: string): value is TableAutoScrollDirection =>
  DIRECTION_VALUES.some((direction) => direction === value);

interface HeaderButtonProps {
  isActive: boolean;
  isPaused: boolean;
  onClick: () => void;
}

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
        size="compact-xs"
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

interface ControlsProps {
  direction: TableAutoScrollDirection;
  isPaused: boolean;
  pauseAtEnds: number;
  presentationRootRef: RefObject<HTMLDivElement>;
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

  const speedOptions = useMemo(
    () => [
      { value: "slow", label: t`Slow` },
      { value: "normal", label: t`Normal` },
      { value: "fast", label: t`Fast` },
      { value: "very-fast", label: t`Very fast` },
    ],
    [],
  );
  const directionOptions = useMemo(
    () => [
      { value: "bounce", label: t`Down and up` },
      { value: "down", label: t`Down, then restart` },
    ],
    [],
  );
  const pauseOptions = useMemo(
    () => [
      { value: "0", label: t`No pause` },
      { value: "2000", label: t`2 seconds` },
      { value: "3000", label: t`3 seconds` },
      { value: "5000", label: t`5 seconds` },
    ],
    [],
  );

  return (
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

        <Popover position="top" shadow="md">
          <Popover.Target>
            <Tooltip label={t`Auto scroll settings`}>
              <ActionIcon aria-label={t`Auto scroll settings`} variant="subtle">
                <Icon name="gear" />
              </ActionIcon>
            </Tooltip>
          </Popover.Target>
          <Popover.Dropdown className={S.settings}>
            <Stack gap="sm">
              <Select
                allowDeselect={false}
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

        <Tooltip
          label={isFullscreen ? t`Exit fullscreen` : t`Enter fullscreen`}
        >
          <ActionIcon
            aria-label={isFullscreen ? t`Exit fullscreen` : t`Enter fullscreen`}
            variant="subtle"
            onClick={toggleFullscreen}
          >
            <Icon name={isFullscreen ? "contract" : "expand"} />
          </ActionIcon>
        </Tooltip>

        <Tooltip label={t`Stop presentation`}>
          <ActionIcon
            aria-label={t`Stop presentation`}
            color="danger"
            variant="subtle"
            onClick={onStop}
          >
            <Icon name="close" />
          </ActionIcon>
        </Tooltip>
      </Group>
    </Paper>
  );
}
