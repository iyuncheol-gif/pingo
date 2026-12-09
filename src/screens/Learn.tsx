import { PathMap } from "../components/path/PathMap";

/**
 * 학습 탭 — 경로 하나만 보여 준다.
 * 예전의 '이어서 학습' 카드는 지웠다. 들어오면 지금 할 동그라미로 스크롤되고,
 * 멀리 벗어나면 '현재 위치로' 버튼이 뜨므로 같은 일을 두 번 안내할 필요가 없다.
 */
export function Learn({
  onStart,
}: {
  onStart: (unitId: string, lessonIndex: number, practice: boolean) => void;
}) {
  return (
    <div className="learn">
      <PathMap onStart={onStart} />
    </div>
  );
}
