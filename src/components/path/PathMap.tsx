import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ALL_UNITS, SECTIONS, nodeCount, type Unit } from "../../data/course";
import { LESSONS_PER_LEVEL, lessonsFor, useCourseProgress, useStore } from "../../state/store";
import { Button, Modal } from "../ui";
import { useState as useReactState } from "react";
import {
  IconArrowUp,
  IconBook,
  IconCheck,
  IconCrown,
  IconLock,
  IconQuest,
  IconSections,
} from "../../art/brand";
import { SectionOverview } from "./SectionOverview";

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

/** 화면이 바뀐 뒤 어디로 스크롤할지 — 내용이 통째로 바뀌므로 직접 옮긴다(WebKit엔 스크롤 앵커링이 없다) */
type ScrollJob = { to: "top" } | { to: "current" } | { to: "unit"; id: string } | { to: "y"; y: number };

/**
 * 학습 경로. 듀오링고처럼 한 번에 섹션 하나만 그린다.
 * 위쪽 띠에는 지금 보이는 유닛이 표시되고, 띠를 누르면 섹션 목록이 열린다.
 */
export function PathMap({ onStart }: Props) {
  const { unitStatus, current } = useCourseProgress();
  const { state } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const currentRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLButtonElement>(null);
  const unitRefs = useRef(new Map<string, HTMLDivElement>());
  const job = useRef<ScrollJob | null>(null);
  const savedY = useRef(0);

  // 지금 공부할 섹션 — 코스를 다 끝냈으면 마지막 섹션
  const currentSectionId = current
    ? ALL_UNITS.find((ref) => ref.unit.id === current.unitId)?.section.id ?? SECTIONS[0].id
    : SECTIONS[SECTIONS.length - 1].id;

  const [viewId, setViewId] = useState(currentSectionId);
  const [overview, setOverview] = useState(false);
  const sectionIndex = Math.max(0, SECTIONS.findIndex((section) => section.id === viewId));
  const section = SECTIONS[sectionIndex];
  const units = unitStatus.filter((entry) => entry.section.id === section.id);
  const [inView, setInView] = useState<string | undefined>(undefined);
  const [fab, setFab] = useState<"up" | "down" | null>(null);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);

  // 섹션을 바꾸거나 목록을 열고 닫은 직후, 그린 다음 바로 스크롤 위치를 맞춘다
  useLayoutEffect(() => {
    const next = job.current;
    if (!next) return;
    job.current = null;
    if (next.to === "top") window.scrollTo(0, 0);
    else if (next.to === "y") window.scrollTo(0, next.y);
    else if (next.to === "current") currentRef.current?.scrollIntoView({ block: "center" });
    else unitRefs.current.get(next.id)?.scrollIntoView({ block: "start" });
  }, [viewId, overview]);

  const show = useCallback((sectionId: string, next: ScrollJob) => {
    job.current = next;
    setOpen(null);
    setOverview(false);
    setViewId(sectionId);
  }, []);

  const openOverview = () => {
    savedY.current = window.scrollY;
    job.current = { to: "top" };
    setOpen(null);
    setOverview(true);
  };
  const closeOverview = useCallback(() => {
    job.current = { to: "y", y: savedY.current };
    setOverview(false);
  }, []);

  // 띠에 표시할 유닛과 '현재 위치로' 버튼 방향을 스크롤에 맞춰 갱신한다
  useEffect(() => {
    if (overview) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const barBottom = barRef.current?.getBoundingClientRect().bottom ?? 0;
      const line = barBottom + 28;
      let seen = units[0]?.unit.id;
      for (const entry of units) {
        const el = unitRefs.current.get(entry.unit.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= line) seen = entry.unit.id;
        else break;
      }
      setInView(seen);

      const gap = SECTIONS.findIndex((item) => item.id === currentSectionId) - sectionIndex;
      if (!current) return setFab(null);
      if (gap !== 0) return setFab(gap > 0 ? "down" : "up");
      const node = currentRef.current?.getBoundingClientRect();
      const tabbar = document.querySelector(".tabbar")?.getBoundingClientRect();
      const floor = tabbar && tabbar.height > 0 ? tabbar.top : window.innerHeight;
      if (!node) setFab(null);
      else if (node.top > floor) setFab("down");
      else if (node.bottom < barBottom) setFab("up");
      else setFab(null);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
    // units는 unitStatus·viewId에서 나오므로 둘만 보면 된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overview, viewId, unitStatus, current, currentSectionId, sectionIndex]);

  const goCurrent = () => {
    if (viewId !== currentSectionId) show(currentSectionId, { to: "current" });
    else currentRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  if (overview) {
    return (
      <SectionOverview
        unitStatus={unitStatus}
        currentUnitId={current?.unitId ?? null}
        currentSectionId={currentSectionId}
        onClose={closeOverview}
        onSection={(id) =>
          show(id, id === currentSectionId && current ? { to: "current" } : { to: "top" })
        }
        onUnit={(sectionId, unitId) => show(sectionId, { to: "unit", id: unitId })}
      />
    );
  }

  const inViewIndex = Math.max(0, units.findIndex((entry) => entry.unit.id === inView));
  const inViewUnit = units[inViewIndex]?.unit;
  const sectionOpen = units.some((entry) => entry.unlocked);
  const next = SECTIONS[sectionIndex + 1];
  const nextOpen = next ? unitStatus.some((entry) => entry.section.id === next.id && entry.unlocked) : false;

  return (
    <div className="path">
      <button
        ref={barRef}
        type="button"
        className="path-bar"
        style={{ ["--hue" as string]: section.hue }}
        onClick={openOverview}
        aria-label={`섹션 목록 열기. 지금 보는 곳: 섹션 ${sectionIndex + 1} ${section.title}, 유닛 ${
          inViewIndex + 1
        } ${inViewUnit?.title ?? ""}`}
      >
        <span className="path-bar__text">
          <span className="path-bar__kicker">
            섹션 {sectionIndex + 1} · {section.cefr} {section.title}
          </span>
          <span key={inViewUnit?.id} className="path-bar__title">
            <span className="path-bar__no">유닛 {inViewIndex + 1}</span>
            {inViewUnit?.title}
          </span>
        </span>
        <span className="path-bar__more" aria-hidden="true">
          <IconSections size={18} />
        </span>
      </button>

      {!sectionOpen && (
        <p className="path-note">
          <IconLock size={14} /> 미리 보기예요. 앞 섹션을 마치면 열려요.
        </p>
      )}

      {units.map((entry, index) => (
        <UnitBlock
          key={entry.unit.id}
          number={index + 1}
          unitRef={(el) => {
            if (el) unitRefs.current.set(entry.unit.id, el);
            else unitRefs.current.delete(entry.unit.id);
          }}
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

      {next ? (
        <div className="section-next" style={{ ["--hue" as string]: next.hue }}>
          <span className="section-next__rule" aria-hidden="true" />
          <span className="section-next__kicker">다음 섹션</span>
          <span className="cefr-badge" aria-hidden="true">
            {next.cefr}
          </span>
          <h3 className="t-head">
            섹션 {sectionIndex + 2} · {next.title}
          </h3>
          <p className="t-cap">{nextOpen ? next.blurb : "이 섹션을 마치면 열려요"}</p>
          <Button
            size="sm"
            tone={nextOpen ? "brand" : "ghost"}
            className={nextOpen ? "btn--hue" : ""}
            onClick={() => show(next.id, { to: "top" })}
          >
            {nextOpen ? "다음 섹션으로" : "미리 보기"}
          </Button>
        </div>
      ) : (
        <div className="path__end">
          <IconCrown size={30} />
          <p className="t-head">코스의 끝이에요</p>
          <p className="t-cap">복습 노드를 다시 풀면 기억이 오래 갑니다.</p>
        </div>
      )}

      {/* 경로 끝에 붙인 sticky 받침 — 화면 아래에 머물면서 경로 열의 오른쪽 끝에 맞춰진다 */}
      <div className="path__dock">
        <button
          type="button"
          className={`path-fab ${fab ? "is-on" : ""} ${fab === "down" ? "is-down" : ""}`}
          onClick={goCurrent}
          aria-label="현재 위치로"
          title="현재 위치로"
          tabIndex={fab ? 0 : -1}
          aria-hidden={!fab}
        >
          <IconArrowUp size={22} />
        </button>
      </div>
    </div>
  );
}

interface UnitProps {
  number: number;
  unitRef: (el: HTMLDivElement | null) => void;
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
  number,
  unitRef,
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
    <div className="unit" ref={unitRef} style={{ ["--hue" as string]: hue }}>
      {/* 카드 없이 글자만 — 위쪽 띠가 이미 색을 맡고 있다 */}
      <div className={`unit__head ${unlocked ? "" : "is-locked"}`}>
        <div className="unit__meta">
          <span className="unit__no">
            유닛 {number}
            <span className="unit__count">
              {done >= total ? " · 완료" : ` · ${Math.min(done, total)}/${total}`}
            </span>
          </span>
          <h3 className="unit__title">{unit.title}</h3>
          <p className="unit__blurb">{unit.blurb}</p>
        </div>
        {unlocked && (
          <button
            type="button"
            className="unit__guide"
            onClick={() => setGuide(true)}
            aria-label={`${unit.title} 가이드북 열기`}
          >
            <IconBook size={20} />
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
