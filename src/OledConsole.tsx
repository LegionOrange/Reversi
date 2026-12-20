import type { Difficulty, GameMode, Player } from "./gameTypes";

export const DIFFICULTY_OPTIONS: ReadonlyArray<{
  value: Difficulty;
  label: string;
  shortLabel: string;
}> = [
  { value: "easy", label: "Lätt", shortLabel: "LÄTT" },
  { value: "normal", label: "Normal", shortLabel: "NORMAL" },
  { value: "hard", label: "Svår", shortLabel: "SVÅR" },
  { value: "expert", label: "Expert", shortLabel: "EXPERT" },
];

type OledConsoleProps = {
  lightScore: number;
  darkScore: number;
  lightLabel: string;
  darkLabel: string;
  current: Player;
  status: string;
  moveNumber: number;
  mode: GameMode;
  difficulty: Difficulty;
  canUndo: boolean;
  isGameOver: boolean;
  onUndo: () => void;
  onDifficultyChange: (difficulty: Difficulty) => void;
};

function OledScore({
  tone,
  label,
  value,
  active,
}: {
  tone: Player;
  label: string;
  value: number;
  active: boolean;
}) {
  return (
    <div
      className={`oled-score oled-score--${tone}${active ? " is-active" : ""}`}
      data-testid={`oled-${tone}-score`}
      data-value={value}
      aria-label={`${label}: ${value}${active ? ", aktiv spelare" : ""}`}
    >
      <span className="oled-score__label" title={label}>{label}</span>
      <span className="oled-score__value">{String(value).padStart(2, "0")}</span>
      <span className="oled-score__state">{active ? "● AKTIV" : "○ STANDBY"}</span>
    </div>
  );
}

export function OledConsole({
  lightScore,
  darkScore,
  lightLabel,
  darkLabel,
  current,
  status,
  moveNumber,
  mode,
  difficulty,
  canUndo,
  isGameOver,
  onUndo,
  onDifficultyChange,
}: OledConsoleProps) {
  const difficultyLabel = DIFFICULTY_OPTIONS.find(
    (option) => option.value === difficulty,
  )?.label ?? difficulty;
  const undoLabel = mode === "p2p"
    ? "Ångra är inte tillgängligt i P2P-läge"
    : "Ångra senaste draget";
  const footerMode = mode === "cpu"
    ? `CPU · ${difficultyLabel}`
    : mode === "local"
      ? "LOKALT · TVÅ SPELARE"
      : "P2P · ÅNGRA AV";

  return (
    <section
      className="oled-console"
      data-testid="oled-console"
      data-mode={mode}
      data-difficulty={difficulty}
      data-current={current}
      data-move-number={moveNumber}
      aria-label="OLED poängtavla och spelkontroller"
    >
      <div className="oled-console__topline" aria-hidden="true">
        <span>REVERSI · OLED</span>
        <span className="oled-console__led" />
      </div>
      <div className="oled-screen">
        <div className="oled-screen__scanlines" aria-hidden="true" />
        <div className="oled-screen__glare" aria-hidden="true" />
        <div className="oled-screen__content">
          <div className="oled-status">
            <span className="oled-status__text" aria-live="polite" title={status}>
              {status}
            </span>
            <span className="oled-status__move">
              DRAG {String(moveNumber).padStart(2, "0")}
            </span>
          </div>

          <div className="oled-scores">
            <OledScore
              tone="light"
              label={lightLabel}
              value={lightScore}
              active={!isGameOver && current === "light"}
            />
            <span className="oled-scores__separator" aria-hidden="true">:</span>
            <OledScore
              tone="dark"
              label={darkLabel}
              value={darkScore}
              active={!isGameOver && current === "dark"}
            />
          </div>

          <div className="oled-controls">
            <button
              type="button"
              className="oled-undo"
              data-testid="oled-undo"
              onClick={onUndo}
              disabled={mode === "p2p" || !canUndo}
              aria-label={undoLabel}
              title={undoLabel}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M9 7 4 12l5 5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M5 12h8a6 6 0 0 1 6 6" strokeLinecap="round" />
              </svg>
              <span>ÅNGRA</span>
            </button>

            <div
              className="oled-difficulty"
              role="group"
              aria-label="Svårighetsgrad"
              aria-disabled={mode !== "cpu"}
            >
              {DIFFICULTY_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="oled-difficulty__button"
                  data-difficulty={option.value}
                  aria-pressed={difficulty === option.value}
                  aria-label={`Svårighetsgrad ${option.label}`}
                  title={mode === "cpu" ? option.label : "Välj datorläge i spelmenyn"}
                  disabled={mode !== "cpu"}
                  onClick={() => onDifficultyChange(option.value)}
                >
                  {option.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="oled-footer" aria-hidden="true">
            <span>{footerMode}</span>
            <span>{isGameOver ? "SLUT" : current === "light" ? "LJUS" : "MÖRK"}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
