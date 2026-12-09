import { IconCheck, IconCrown, IconGem, Mascot } from "../art/brand";
import { Button, Ring } from "../components/ui";
import type { LessonResult } from "../components/lesson/LessonPlayer";
import { useStore } from "../state/store";

/** 이번 레슨이 동그라미(레벨) 안에서 어디까지 왔는지 */
export interface LevelStep {
  level: number;
  /** 이번 레슨까지 마친 수 */
  round: number;
  of: number;
  levelDone: boolean;
  isReview: boolean;
}

export function Result({
  result,
  step,
  onContinue,
  onNext,
  nextLabel,
  heartEarned = false,
}: {
  result: LessonResult;
  /** 다시 풀기처럼 진도에 들어가지 않는 레슨이면 비운다 */
  step: LevelStep | null;
  onContinue: () => void;
  /** 같은 동그라미의 다음 레슨을 바로 시작 */
  onNext?: () => void;
  /** onNext 버튼 글자. 없으면 "레슨 N 바로 하기" */
  nextLabel?: string;
  /** 하트 받기 연습을 끝내 하트 하나를 받았다 */
  heartEarned?: boolean;
}) {
  const { state } = useStore();
  // 접은 아이폰 듀오(높이 678)나 주소창이 위에 붙는 안드로이드 크롬(약 800)에서도
  // 아래 버튼 두 개가 한 화면에 들어오게 한다. screens.css의 max-height 840과 맞춘다.
  const compact = typeof window !== "undefined" && window.innerHeight < 840;
  const minutes = Math.floor(result.seconds / 60);
  const seconds = result.seconds % 60;

  return (
    <div className="result">
      <div className="result__hero">
        <Mascot size={compact ? 150 : 240} mood={result.perfect || heartEarned ? "happy" : "idle"} />
        <h1 className="t-display">
          {heartEarned ? "하트를 받았어요!" : result.perfect ? "완벽했어요!" : "레슨 완료!"}
        </h1>
        <p className="t-body" style={{ color: "var(--ink-2)" }}>
          {heartEarned
            ? `연습을 끝내서 하트 하나가 돌아왔어요. 지금 하트 ${state.hearts}개.`
            : result.perfect
              ? "한 문제도 틀리지 않았어요. 보너스 XP를 받았습니다."
              : "틀린 문제는 다시 나와요. 반복이 기억을 만듭니다."}
        </p>
      </div>

      {step && (
        <div className="result__level card card--flat">
          <div className="result__level-head">
            <strong className="t-head">
              {step.isReview
                ? "유닛 완료!"
                : step.levelDone
                  ? `레벨 ${step.level} 완료`
                  : `레벨 ${step.level} · 레슨 ${step.round}/${step.of}`}
            </strong>
            <span className="t-cap">
              {step.isReview
                ? "다음 유닛이 열렸어요"
                : step.levelDone
                  ? "다음 레벨이 열렸어요"
                  : `${step.of - step.round}개 더 하면 다음 레벨이 열려요`}
            </span>
          </div>
          {!step.isReview && (
            <span className="node-pop__bar" aria-hidden="true">
              {Array.from({ length: step.of }).map((_, seg) => (
                <i key={seg} className={seg < step.round ? "is-on" : ""} />
              ))}
            </span>
          )}
        </div>
      )}

      <div className="result__tiles">
        <div className="result__tile" style={{ ["--hue" as string]: "var(--gold)" }}>
          <span className="result__cap">획득 XP</span>
          <strong>{result.xp}</strong>
        </div>
        <div className="result__tile" style={{ ["--hue" as string]: "var(--ok)" }}>
          <span className="result__cap">정확도</span>
          <strong>{result.accuracy}%</strong>
        </div>
        <div className="result__tile" style={{ ["--hue" as string]: "var(--teal)" }}>
          <span className="result__cap">소요 시간</span>
          <strong>
            {minutes}:{String(seconds).padStart(2, "0")}
          </strong>
        </div>
      </div>

      <div className="result__goal card card--flat">
        <Ring value={state.todayXp} max={state.goalXp} size={54} stroke={6}>
          {Math.min(state.todayXp, state.goalXp)}
        </Ring>
        <div className="grow">
          <strong className="t-head">
            {state.todayXp >= state.goalXp ? "오늘 목표 달성!" : `오늘 목표까지 ${state.goalXp - state.todayXp} XP`}
          </strong>
          <p className="t-cap">
            {state.todayXp >= state.goalXp
              ? `연속 ${state.streak}일째 이어가는 중`
              : "조금만 더 하면 스트릭이 이어져요"}
          </p>
        </div>
        <span className="chip">
          <IconGem size={16} /> +{result.perfect ? 8 : 4}
        </span>
      </div>

      {result.perfect && (
        <p className="result__bonus">
          <IconCrown size={18} /> 만점 보너스 +5 XP
        </p>
      )}

      {onNext ? (
        <div className="stack" style={{ gap: 10, width: "100%" }}>
          <Button size="lg" block onClick={onNext}>
            {nextLabel ?? `레슨 ${step ? step.round + 1 : ""} 바로 하기`}
          </Button>
          <Button size="lg" block tone="ghost" onClick={onContinue}>
            경로로 돌아가기
          </Button>
        </div>
      ) : (
        <Button size="lg" block onClick={onContinue}>
          <IconCheck size={20} /> 계속하기
        </Button>
      )}
    </div>
  );
}
