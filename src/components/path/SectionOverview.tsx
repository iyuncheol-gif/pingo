import { useEffect, useState } from "react";
import { SECTIONS, TIER_LABEL } from "../../data/course";
import type { useCourseProgress } from "../../state/store";
import { Button } from "../ui";
import { IconCheck, IconChevron, IconLock, IconX } from "../../art/brand";

type UnitStatus = ReturnType<typeof useCourseProgress>["unitStatus"];

interface Props {
  unitStatus: UnitStatus;
  currentUnitId: string | null;
  currentSectionId: string;
  onClose: () => void;
  /** 섹션을 고르면 경로가 그 섹션으로 바뀐다 */
  onSection: (sectionId: string) => void;
  /** 유닛을 고르면 그 섹션으로 바꾸고 해당 유닛까지 바로 내려간다 */
  onUnit: (sectionId: string, unitId: string) => void;
}

const STATE_LABEL = {
  done: "완료",
  current: "학습 중",
  open: "열림",
  locked: "잠김",
} as const;

const ACTION_LABEL = {
  done: "다시 보기",
  current: "계속하기",
  open: "보기",
  locked: "미리 보기",
} as const;

/**
 * 섹션 목록 — 듀오링고처럼 경로 위쪽 띠를 누르면 열린다.
 * 카드를 겹겹이 쌓지 않고 줄로만 나눈다. 유닛 목록을 펼치면 원하는 유닛으로 바로 간다.
 */
export function SectionOverview({
  unitStatus,
  currentUnitId,
  currentSectionId,
  onClose,
  onSection,
  onUnit,
}: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const finishedAll = unitStatus.filter(
    (entry) => entry.done >= entry.total,
  ).length;

  return (
    <div className="overview">
      <header className="overview__head">
        <div className="grow">
          <h2 className="t-title">섹션</h2>
          <p className="t-cap">
            유닛 {unitStatus.length}개 중 {finishedAll}개 완료
          </p>
        </div>
        <button
          type="button"
          className="overview__close"
          onClick={onClose}
          aria-label="경로로 돌아가기"
        >
          <IconX size={18} />
        </button>
      </header>

      <ol className="overview__list">
        {SECTIONS.map((section, index) => {
          const units = unitStatus.filter(
            (entry) => entry.section.id === section.id,
          );
          const finished = units.filter(
            (entry) => entry.done >= entry.total,
          ).length;
          const nodesDone = units.reduce(
            (sum, entry) => sum + Math.min(entry.done, entry.total),
            0,
          );
          const nodesAll = units.reduce((sum, entry) => sum + entry.total, 0);
          const isDone = finished === units.length;
          const isCurrent = section.id === currentSectionId && !isDone;
          const isOpen = units.some((entry) => entry.unlocked);
          const status = isDone
            ? "done"
            : isCurrent
              ? "current"
              : isOpen
                ? "open"
                : "locked";
          const nowIndex = isCurrent
            ? units.findIndex((entry) => entry.unit.id === currentUnitId)
            : -1;
          const showUnits = expanded === section.id;
          const listId = `sect-units-${section.id}`;

          return (
            <li
              key={section.id}
              className={`sect is-${status}`}
              style={{ ["--hue" as string]: section.hue }}
            >
              <div className="sect__top">
                <span className="cefr-badge" aria-hidden="true">
                  {section.cefr}
                </span>
                <div className="sect__text">
                  <span className="sect__meta">
                    섹션 {index + 1} · {TIER_LABEL[section.tier]}
                    <span className="sect__state">
                      {status === "done" && <IconCheck size={12} />}
                      {status === "locked" && <IconLock size={11} />}
                      {STATE_LABEL[status]}
                    </span>
                  </span>
                  <h3 className="sect__title">{section.title}</h3>
                  <p className="sect__blurb">{section.blurb}</p>
                </div>
              </div>

              {/* 잠긴 섹션은 빈 막대만 늘어놓게 되므로 진도를 숨긴다 */}
              {status !== "locked" && (
                <div className="sect__progress">
                  <span
                    className="sect__track"
                    role="progressbar"
                    aria-label={`${section.title} 진도`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round((nodesDone / nodesAll) * 100)}
                  >
                    <i style={{ width: `${(nodesDone / nodesAll) * 100}%` }} />
                  </span>
                  <span className="sect__count">
                    유닛 {finished}/{units.length}
                  </span>
                </div>
              )}

              {nowIndex >= 0 && (
                <p className="sect__now">
                  지금{" "}
                  <strong>
                    유닛 {nowIndex + 1} · {units[nowIndex].unit.title}
                  </strong>
                </p>
              )}

              <div className="sect__actions">
                <Button
                  size="sm"
                  tone={isCurrent ? "brand" : "ghost"}
                  className={isCurrent ? "btn--hue" : ""}
                  onClick={() => onSection(section.id)}
                >
                  {ACTION_LABEL[status]}
                </Button>
                <button
                  type="button"
                  className={`sect__toggle ${showUnits ? "is-on" : ""}`}
                  aria-expanded={showUnits}
                  aria-controls={listId}
                  onClick={() => setExpanded(showUnits ? null : section.id)}
                >
                  유닛 {units.length}개 <IconChevron size={14} />
                </button>
              </div>

              {showUnits && (
                <ol className="sect__units" id={listId}>
                  {units.map((entry, unitIndex) => {
                    const complete = entry.done >= entry.total;
                    const isNow = unitIndex === nowIndex;
                    const state = complete
                      ? "is-done"
                      : isNow
                        ? "is-now"
                        : entry.unlocked
                          ? ""
                          : "is-locked";
                    return (
                      <li key={entry.unit.id}>
                        <button
                          type="button"
                          className={`sect__unit ${state}`}
                          onClick={() => onUnit(section.id, entry.unit.id)}
                        >
                          <span className="sect__unit-no">{unitIndex + 1}</span>
                          <span className="sect__unit-title">
                            {entry.unit.title}
                          </span>
                          <span className="sect__unit-side">
                            {complete ? (
                              <IconCheck size={15} />
                            ) : isNow ? (
                              "지금"
                            ) : !entry.unlocked ? (
                              <IconLock size={13} />
                            ) : (
                              `${Math.min(entry.done, entry.total)}/${entry.total}`
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
