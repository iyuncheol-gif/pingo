import { useEffect, useRef, useState } from "react";
import { ALL_UNITS, SECTIONS, TIER_LABEL, nodeCount, type Unit } from "../../data/course";
import { LESSONS_PER_LEVEL, lessonsFor, useCourseProgress, useStore } from "../../state/store";
import { Button, Modal } from "../ui";
import { useState as useReactState } from "react";
import { IconBook, IconCheck, IconCrown, IconLock, IconQuest } from "../../art/brand";

interface Props {
  onStart: (unitId: string, lessonIndex: number, practice: boolean) => void;
}

/** 좌우로 감기는 경로 — 유닛 경계에서 끊기지 않도록 코스 전체 노드 번호로 계산한다. */
const WAVE = [0, 46, 70, 46, 0, -46, -70, -46];
const waveOffset = (globalIndex: number) => WAVE[globalIndex % WAVE.length];

/** 유닛이 시작되는 전역 노드 번호 — 경로의 물결이 유닛을 넘어 이어지게 한다. */
function startIndexOf(unitId: string): number {
  let total = 0;
  for (const ref of ALL_UNITS) {
    if (ref.unit.id === unitId) return total;
    total += nodeCount(ref.unit);
  }
  return total;
}

export function PathMap({ onStart }: Props) {
  const { unitStatus, current } = useCourseProgress();
  const { state } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const currentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);

  return (
    <div className="path">
      {SECTIONS.map((section) => {
        const units = unitStatus.filter((entry) => entry.section.id === section.id);
        const sectionDone = units.every((entry) => entry.done >= entry.total);
        const sectionOpen = units.some((entry) => entry.unlocked);
        return (
          <section key={section.id} className="path__section">
            <header className="section-head" style={{ ["--hue" as string]: section.hue }}>
              <div>
                <span className="section-head__tier">
                  {TIER_LABEL[section.tier]} · {section.cefr}
                </span>
                <h2 className="t-title">{section.title}</h2>
                <p className="t-cap">{section.blurb}</p>
              </div>
              {(sectionDone || !sectionOpen) && (
                <span className={`section-head__state ${sectionDone ? "is-done" : "is-locked"}`}>
                  {sectionDone ? <IconCheck size={20} /> : <IconLock size={18} />}
                </span>
              )}
            </header>

            {units.map((entry) => (
              <UnitBlock
                key={entry.unit.id}
                startIndex={startIndexOf(entry.unit.id)}
                unit={entry.unit}
                cefr={entry.section.cefr}
                sectionTitle={entry.section.title}
                sectionCanDo={entry.section.canDo}
                hue={entry.unit.hue}
                done={entry.done}
                unlocked={entry.unlocked}
                currentUnitId={current?.unitId ?? null}
                currentIndex={current?.lessonIndex ?? -1}
                openId={open}
                setOpen={setOpen}
                onStart={onStart}
                currentRef={currentRef}
                gems={state.gems}
                rounds={state.rounds}
              />
            ))}
          </section>
        );
      })}
      <div className="path__end">
        <IconCrown size={30} />
        <p className="t-head">코스의 끝이에요</p>
        <p className="t-cap">복습 노드를 다시 풀면 기억이 오래 갑니다.</p>
      </div>
    </div>
  );
}

interface UnitProps {
  startIndex: number;
  unit: Unit;
  cefr: string;
  sectionTitle: string;
  sectionCanDo: string[];
  hue: string;
  done: number;
  unlocked: boolean;
  currentUnitId: string | null;
  currentIndex: number;
  openId: string | null;
  setOpen: (id: string | null) => void;
  onStart: Props["onStart"];
  currentRef: React.RefObject<HTMLDivElement>;
  gems: number;
  rounds: Record<string, number>;
}

function UnitBlock({
  startIndex,
  unit,
  cefr,
  sectionTitle,
  sectionCanDo,
  hue,
  done,
  unlocked,
  currentUnitId,
  currentIndex,
  openId,
  setOpen,
  onStart,
  currentRef,
  rounds,
}: UnitProps) {
  const total = nodeCount(unit);
  const [guide, setGuide] = useReactState(false);
  return (
    <div className="unit" style={{ ["--hue" as string]: hue }}>
      <div className={`unit__banner ${unlocked ? "" : "is-locked"}`}>
        <div className="unit__meta">
          <span className="unit__eyebrow">{unit.title}</span>
          <p className="unit__blurb">{unit.blurb}</p>
        </div>
        <span className="unit__count">
          {Math.min(done, total)}/{total}
        </span>
        {unlocked && (
          <button
            type="button"
            className="unit__guide"
            onClick={() => setGuide(true)}
            aria-label={`${unit.title} 가이드북 열기`}
          >
            <IconBook size={18} />
          </button>
        )}
      </div>

      <Modal open={guide} onClose={() => setGuide(false)}>
        <div className="guide">
          <span className="guide__cefr">{cefr} · {unit.title}</span>
          <h2 className="t-title">이 유닛을 마치면</h2>
          <p className="guide__cando">{unit.canDo}</p>

          <h3 className="guide__h">배우는 문법</h3>
          <p className="guide__grammar">{unit.grammar}</p>

          <h3 className="guide__h">핵심 단어</h3>
          <ul className="guide__words">
            {unit.words.map((word) => (
              <li key={word.en}>
                <strong className="t-en">{word.en}</strong>
                <span>{word.ko}</span>
              </li>
            ))}
          </ul>

          <h3 className="guide__h">예문</h3>
          <ul className="guide__examples">
            {unit.sentences.slice(0, 3).map((sentence) => (
              <li key={sentence.en}>
                <strong className="t-en">{sentence.en}</strong>
                <span>{sentence.ko}</span>
              </li>
            ))}
          </ul>

          <h3 className="guide__h">{sectionTitle} 과정 목표</h3>
          <ul className="guide__cando-list">
            {sectionCanDo.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>

          <Button block style={{ marginTop: 18 }} onClick={() => setGuide(false)}>
            닫기
          </Button>
        </div>
      </Modal>

      <ol className="nodes">
        {Array.from({ length: total }).map((_, index) => {
          const isReview = index === total - 1;
          const complete = index < done;
          const isCurrent = unlocked && unit.id === currentUnitId && index === currentIndex;
          const locked = !unlocked || index > done;
          const id = `${unit.id}-${index}`;
          const offset = waveOffset(startIndex + index);

          const popped = openId === id && !locked;
          const need = lessonsFor(isReview);
          // 동그라미 안에서 마친 레슨 수 — 완료한 동그라미는 꽉 찬 것으로 본다
          const filled = complete ? need : rounds[`${unit.id}:${index}`] ?? 0;
          const level = index + 1;

          return (
            <li
              key={id}
              className="nodes__row"
              /* transform 대신 left — transform은 쌓임 맥락을 만들어
                 팝오버가 아래쪽 노드에 가려지고 fixed 스크림까지 깨진다 */
              style={{ left: offset, zIndex: popped ? 80 : undefined }}
            >
              <div className="node-wrap" ref={isCurrent ? currentRef : undefined}>
                {/* 진행 중인 동그라미는 점으로 위치가 보이므로 '시작' 깃발은 처음에만 */}
                {isCurrent && openId === null && filled === 0 && <span className="node__flag">시작</span>}
                <button
                  type="button"
                  className={`node ${complete ? "is-done" : ""} ${isCurrent ? "is-current" : ""} ${
                    locked ? "is-locked" : ""
                  } ${isReview ? "is-review" : ""}`}
                  disabled={locked}
                  aria-label={`${unit.title} ${
                    isReview ? "유닛 복습" : `레벨 ${level}, 레슨 ${filled}/${need} 완료`
                  }`}
                  onClick={() => setOpen(openId === id ? null : id)}
                >
                  <span className="node__face">
                    {locked ? (
                      <IconLock size={26} />
                    ) : complete ? (
                      <IconCheck size={28} />
                    ) : isReview ? (
                      <IconCrown size={28} />
                    ) : (
                      <IconQuest size={27} />
                    )}
                    {!isReview && (
                      <span className="node__pips" aria-hidden="true">
                        {Array.from({ length: LESSONS_PER_LEVEL }).map((_, pip) => (
                          <i key={pip} className={pip < filled ? "is-on" : ""} />
                        ))}
                      </span>
                    )}
                  </span>
                </button>

                {popped && (
                  <>
                    <button
                      type="button"
                      className="node-scrim"
                      aria-label="닫기"
                      onClick={() => setOpen(null)}
                    />
                  <div className="node-pop" role="dialog" aria-label="레슨 시작">
                    <span className="node-pop__kicker">
                      {isReview
                        ? "유닛 복습"
                        : complete
                          ? `레벨 ${level} · 완료`
                          : `레벨 ${level} · 레슨 ${filled + 1} / ${need}`}
                    </span>
                    <h3 className="t-head">{unit.title}</h3>
                    {!isReview && (
                      <span className="node-pop__bar" aria-hidden="true">
                        {Array.from({ length: need }).map((_, seg) => (
                          <i key={seg} className={seg < filled ? "is-on" : ""} />
                        ))}
                      </span>
                    )}
                    <p className="t-cap">
                      {isReview
                        ? "이 유닛의 모든 단어와 문장을 섞어서 확인해요."
                        : complete
                          ? unit.blurb
                          : `레슨 ${need}개를 마치면 다음 레벨이 열려요.`}
                    </p>
                    <Button
                      block
                      size="sm"
                      style={{ marginTop: 12 }}
                      onClick={() => {
                        setOpen(null);
                        onStart(unit.id, index, complete);
                      }}
                    >
                      {complete ? "복습하기" : filled > 0 ? `레슨 ${filled + 1} 시작` : "시작하기"}
                    </Button>
                    {complete && <p className="node-pop__note">하트를 소모하지 않아요</p>}
                  </div>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {done >= total && (
        <div className="unit__clear">
          <IconQuest size={18} />
          <span className="t-cap">유닛 완료 — 복습으로 기억을 굳혀 보세요</span>
        </div>
      )}
    </div>
  );
}
