/* ============================================================
   레슨 생성기
   난이도(tier)가 문제 구성을 바꾼다 — 듀오링고의 섹션별 난이도 상승을 재현.
     tier 1 기초 : 보기 3개, 미끼 2개, 타이핑 없음, 짧은 문장
     tier 2 초급 : 보기 4개, 미끼 3개, 타이핑 소량
     tier 3 중급 : 보기 4개, 미끼 4개, 타이핑/듣기 비중 증가
     tier 4 상급 : 보기 5개, 미끼 5개, 타이핑 중심, 긴 문장
   유닛 복습 노드는 한 단계 더 어렵게 취급한다.
   ============================================================ */

import { ALL_UNITS, type Sentence, type Tier, type Word } from "../data/course";
import { hasArt, looksAlike } from "../art/pictograms";
import { josa } from "../lib/ko";
import { hashString, mulberry32, sample, shuffle } from "./rng";
import type { Exercise, LessonSpec } from "./types";

interface TierRule {
  choices: number;
  distractors: number;
  /** 0~1, 문장 문제 중 직접 입력 비율 */
  typeRate: number;
  /** 0~1, 문장 문제 중 듣기 비율 */
  listenRate: number;
}

const TIER_RULES: Record<Tier, TierRule> = {
  1: { choices: 3, distractors: 2, typeRate: 0, listenRate: 0.2 },
  2: { choices: 4, distractors: 3, typeRate: 0.15, listenRate: 0.25 },
  3: { choices: 4, distractors: 4, typeRate: 0.35, listenRate: 0.3 },
  4: { choices: 5, distractors: 5, typeRate: 0.5, listenRate: 0.3 },
};

export const tierRule = (tier: Tier) => TIER_RULES[tier];

const NORMAL_LENGTH = 11;
const REVIEW_LENGTH = 15;
/** 직접 쓰기로 낼 수 있는 문장의 최대 단어 수 */
const MAX_TYPE_WORDS = 12;
/** 단어 배열 문제의 타일 수 상한 (정답 + 미끼) */
const MAX_TILES = 18;

const tokenize = (sentence: Sentence) =>
  sentence.tokens ?? sentence.en.replace(/[.,?!]/g, "").split(/\s+/).filter(Boolean);

const koTokenize = (sentence: Sentence) =>
  sentence.koTokens ?? sentence.ko.replace(/[.,?!]/g, "").split(/\s+/).filter(Boolean);

/** 유닛의 재료를 레슨 수만큼 겹치지 않게 균등 분할한다.
    (이전 구현은 마지막 레슨들이 같은 구간을 다시 받아 문장이 그대로 반복됐다) */
function partition<T>(items: T[], lessonIndex: number, lessonCount: number): { own: T[]; earlier: T[] } {
  if (items.length === 0) return { own: [], earlier: [] };
  const per = Math.max(1, Math.floor(items.length / lessonCount));
  const extra = items.length % lessonCount;
  const start = lessonIndex * per + Math.min(lessonIndex, extra);
  const size = per + (lessonIndex < extra ? 1 : 0);
  return { own: items.slice(start, start + size), earlier: items.slice(0, start) };
}

/** 미끼 단어는 아직 안 배운 상위 난이도에서 끌어오지 않는다 — 초반 레슨이 억지스러워지지 않게. */
function distractorPool(exclude: Word[], tier: Tier): Word[] {
  const names = new Set(exclude.map((w) => w.en));
  const within = ALL_UNITS.filter((ref) => ref.section.tier <= tier).flatMap((ref) => ref.unit.words);
  const pool = within.filter((w) => !names.has(w.en));
  if (pool.length >= 8) return pool;
  return ALL_UNITS.flatMap((ref) => ref.unit.words).filter((w) => !names.has(w.en));
}

function buildBank(tokens: string[], distractorPool: string[], rule: TierRule, rand: () => number) {
  const used = new Set(tokens.map((t) => t.toLowerCase()));
  /* 문장이 길면 미끼를 줄여 타일이 한 화면(좁은 폰 기준)을 넘지 않게 한다.
     그래도 미끼는 최소 2개 — 남은 타일만 주워 담는 문제가 되지 않게 */
  const decoyCount = Math.max(2, Math.min(rule.distractors, MAX_TILES - tokens.length));
  // 후보는 여러 문장의 단어를 이어 붙인 것이라 같은 단어가 여럿 들어 있다 — 미끼가 겹치지 않게 한 번씩만
  const candidates = distractorPool.filter((t) => {
    const key = t.toLowerCase();
    if (used.has(key)) return false;
    used.add(key);
    return true;
  });
  const extras = sample(candidates, decoyCount, rand);
  return shuffle([...tokens, ...extras], rand);
}

export function buildLesson(spec: LessonSpec, attempt = 0): Exercise[] {
  const ref = ALL_UNITS.find((entry) => entry.unit.id === spec.unitId);
  if (!ref) return [];
  const { unit } = ref;

  const effectiveTier = (spec.isReview ? Math.min(4, spec.tier + 1) : spec.tier) as Tier;
  /* 한 동그라미에서 레슨을 세 번 푼다. 같은 재료를 세 번 보므로
     회차가 오를수록 직접 쓰기와 미끼를 늘려 같은 문제를 반복하는 느낌을 줄인다. */
  const round = Math.max(0, Math.min(2, spec.round ?? 0));
  const tierBase = TIER_RULES[effectiveTier];
  const base: TierRule = {
    choices: Math.min(5, tierBase.choices + (round >= 2 ? 1 : 0)),
    distractors: tierBase.distractors + (round >= 1 ? 1 : 0),
    typeRate: Math.min(0.6, tierBase.typeRate + round * 0.1),
    listenRate: tierBase.listenRate,
  };
  const listening = spec.allowListening !== false;
  const rule: TierRule = listening
    ? base
    : { ...base, listenRate: 0, typeRate: Math.min(0.6, base.typeRate + base.listenRate) };
  const rand = mulberry32(hashString(`${spec.unitId}:${spec.lessonIndex}:${attempt}`));

  /* 재료를 셋으로 나눈다.
     - 이번 레슨에서 새로 배우는 것
     - 바로 앞 레슨에서 배운 것(recent) — 복습은 여기서 먼저 꺼낸다
     - 그보다 오래된 것(older) — 칸이 남을 때만
     지나온 재료 전체에서 무작위로 뽑으면 유닛의 첫 문장·첫 단어가
     레슨마다 계속 나와 "같은 문제만 반복된다"는 인상을 준다.
     유닛의 첫 레슨은 앞 유닛 마지막 레슨의 재료로 복습한다. */
  const lessonOwn = <T,>(list: T[], index: number, count: number) =>
    partition(list, index, count).own;
  const wordSplit = partition(unit.words, spec.lessonIndex, unit.lessonCount);
  const sentenceSplit = partition(unit.sentences, spec.lessonIndex, unit.lessonCount);

  const words = spec.isReview ? unit.words : wordSplit.own;
  const newSentences = spec.isReview ? unit.sentences : sentenceSplit.own;

  let recentWords: Word[] = [];
  let olderWords: Word[] = [];
  let recentSentences: Sentence[] = [];
  let olderSentences: Sentence[] = [];
  if (!spec.isReview && spec.lessonIndex > 0) {
    recentWords = lessonOwn(unit.words, spec.lessonIndex - 1, unit.lessonCount);
    recentSentences = lessonOwn(unit.sentences, spec.lessonIndex - 1, unit.lessonCount);
    olderWords = wordSplit.earlier.filter((w) => !recentWords.includes(w));
    olderSentences = sentenceSplit.earlier.filter((s) => !recentSentences.includes(s));
  } else if (!spec.isReview) {
    const prev = ALL_UNITS[ALL_UNITS.indexOf(ref) - 1]?.unit;
    if (prev) {
      const last = prev.lessonCount - 1;
      recentWords = lessonOwn(prev.words, last, prev.lessonCount);
      recentSentences = lessonOwn(prev.sentences, last, prev.lessonCount);
      olderWords = lessonOwn(prev.words, last - 1, prev.lessonCount);
      olderSentences = lessonOwn(prev.sentences, last - 1, prev.lessonCount);
    }
  }
  const reviewWords = [...recentWords, ...olderWords];
  const sentences = [...newSentences, ...recentSentences, ...olderSentences];

  const outsideWords = distractorPool([...words, ...reviewWords], effectiveTier);
  const sentencePool = ALL_UNITS.filter((entry) => entry.section.tier <= effectiveTier).flatMap(
    (entry) => entry.unit.sentences,
  );
  const tokenPool = sentencePool.flatMap((s) => tokenize(s));
  const koTokenPool = sentencePool.flatMap((s) => koTokenize(s));

  const items: Exercise[] = [];
  let seq = 0;
  const nextId = () => `${spec.unitId}-${spec.lessonIndex}-${seq++}`;

  /* --- 1) 단어 문제 후보 ---
     단어마다 낼 수 있는 형태(그림 / 영→한 / 한→영)를 만들어 두기만 한다.
     4)에서 "단어당 하나씩" 먼저 고르고, 칸이 남을 때만 두 번째 형태를 쓴다.
     예전에는 새 단어를 무조건 양방향으로 내서 9문제 중 6문제가
     같은 세 단어를 묻는 레슨이 나왔다. */
  const artPool = outsideWords.filter((w) => hasArt(w.en));

  const imageQuestion = (word: Word, isNew: boolean): Exercise => ({
    kind: "pick-image",
    id: nextId(),
    prompt: `다음 중 '${word.ko}'${josa(word.ko, "은는")} 어느 것인가요?`,
    answer: word,
    choices: shuffle(
      [word, ...sample(artPool.filter((other) => !looksAlike(word.en, other.en)), rule.choices - 1, rand)],
      rand,
    ),
    isNew,
  });

  const wordQuestion = (word: Word, askKorean: boolean, isNew: boolean): Exercise => {
    const decoys = sample(outsideWords, rule.choices - 1, rand);
    return {
      kind: "pick-word",
      id: nextId(),
      prompt: askKorean
        ? `'${word.en}'의 뜻으로 알맞은 것은?`
        : `'${word.ko}'${josa(word.ko, "을를")} 영어로 어떻게 쓸까요?`,
      promptEn: askKorean ? word.en : undefined,
      answer: askKorean ? word.ko : word.en,
      choices: shuffle(
        [askKorean ? word.ko : word.en, ...decoys.map((d) => (askKorean ? d.ko : d.en))],
        rand,
      ),
      isNew,
    };
  };

  /** 새 단어는 그림 → 뜻 → 영어 순서로 익히고, 복습 단어는 형태를 섞는다 */
  const formsOf = (word: Word, fresh: boolean, isNew: boolean): Exercise[] => {
    const forms = [
      ...(hasArt(word.en) ? [imageQuestion(word, isNew)] : []),
      wordQuestion(word, true, isNew && !hasArt(word.en)),
      wordQuestion(word, false, false),
    ];
    return fresh ? forms : shuffle(forms, rand).map((form) => ({ ...form, isNew: false }));
  };

  const isFirstLesson = !spec.isReview && spec.lessonIndex === 0;
  const newGroups = words.map((word, index) =>
    formsOf(word, !spec.isReview, isFirstLesson && index < 2),
  );
  const wordGroups = [
    ...(spec.isReview ? shuffle(newGroups, rand) : newGroups),
    ...shuffle(recentWords, rand).map((word) => formsOf(word, false, false)),
    ...shuffle(olderWords, rand).map((word) => formsOf(word, false, false)),
  ];
  /* 1순위: 모든 단어의 첫 형태 → 2순위: 두 번째 형태 → … */
  const recognitionQueue: Exercise[] = [];
  for (let round = 0; round < 3; round += 1) {
    for (const forms of wordGroups) if (forms[round]) recognitionQueue.push(forms[round]);
  }

  /* --- 2) 문장 다루기 — 문장 하나당 문제 하나. 같은 문장이 여러 번 나오지 않게 한다 --- */
  sentences.forEach((sentence) => {
    const roll = rand();
    const enTokens = tokenize(sentence);
    const koTokens = koTokenize(sentence);

    if (roll < rule.listenRate) {
      items.push({
        kind: "listen",
        id: nextId(),
        tokens: enTokens,
        bank: buildBank(enTokens, tokenPool, rule, rand),
        sentence,
        isNew: false,
      });
      return;
    }
    // 긴 문장을 통째로 치게 하면 실력보다 타자를 시험하게 된다 — 배열로 낸다
    if (enTokens.length <= MAX_TYPE_WORDS && roll < rule.listenRate + rule.typeRate) {
      items.push({
        kind: "type-in",
        id: nextId(),
        direction: "ko->en",
        prompt: sentence.ko,
        accept: [sentence.en],
        sentence,
        isNew: false,
      });
      return;
    }
    const toEnglish = rand() > 0.4;
    items.push({
      kind: "word-bank",
      id: nextId(),
      direction: toEnglish ? "ko->en" : "en->ko",
      prompt: toEnglish ? sentence.ko : sentence.en,
      tokens: toEnglish ? enTokens : koTokens,
      bank: buildBank(toEnglish ? enTokens : koTokens, toEnglish ? tokenPool : koTokenPool, rule, rand),
      sentence,
      isNew: false,
    });
  });

  /* --- 3) 짝 맞추기 (복습/중급 이상에서만) --- */
  if (words.length >= 4 && (spec.isReview || effectiveTier >= 2)) {
    items.push({
      kind: "match",
      id: nextId(),
      pairs: sample(words, Math.min(5, words.length), rand),
      isNew: false,
    });
  }

  /* --- 4) 길이·구성 맞추기 ---
     단순히 앞에서 잘라내면 단어 문제만 남고 문장/듣기 문제가 사라진다.
     인지(고르기) / 산출(쓰기·듣기) / 짝맞추기에 각각 몫을 배정한다. --- */
  const target = spec.isReview ? REVIEW_LENGTH : NORMAL_LENGTH;

  const production = items.filter(
    (item) => item.kind === "word-bank" || item.kind === "listen" || item.kind === "type-in",
  );
  const matching = items.filter((item) => item.kind === "match");

  const wantMatch = Math.min(matching.length, 1);
  const wantProduction = Math.min(
    production.length,
    Math.max(3, Math.round(target * (spec.isReview ? 0.5 : 0.45))),
  );
  const wantRecognition = Math.max(2, target - wantProduction - wantMatch);

  // 단어당 하나씩 먼저 — 새 단어(뱃지)가 큐 맨 앞이라 반드시 남는다
  const chosenRecognition = recognitionQueue.slice(0, wantRecognition);

  // 새 문장 → 바로 앞 레슨 문장 → 오래된 문장 순으로 담는다
  const sentenceOf = (item: Exercise) =>
    "sentence" in item && item.sentence ? item.sentence.en : "";
  const fromList = (list: Sentence[]) => {
    const keys = new Set(list.map((s) => s.en));
    return shuffle(
      production.filter((item) => keys.has(sentenceOf(item))),
      rand,
    );
  };
  const chosenProduction: Exercise[] = [
    ...fromList(newSentences),
    ...fromList(recentSentences),
    ...fromList(olderSentences),
  ].slice(0, wantProduction);

  /* 문장이 모자라 칸을 못 채우면 같은 문장을 또 내지 말고
     인지 문제를 더 넣는다 — 큐 순서상 아직 안 물은 단어가 먼저 나온다 */
  let spare = wantRecognition;
  while (
    chosenRecognition.length + chosenProduction.length + wantMatch < target &&
    spare < recognitionQueue.length
  ) {
    chosenRecognition.push(recognitionQueue[spare]);
    spare += 1;
  }

  /* 듣기는 레슨마다 최소 1개 보장 — 확률만으로는 한 레슨 내내 안 나오는 경우가 잦다 */
  /* 산출 문제 하나를 "같은 문장"의 듣기로 바꾼다. 다른 문장을 새로 뽑으면
     이미 낸 문장과 겹쳐 한 레슨에 같은 문장이 두 번 나온다 */
  if (listening && !chosenProduction.some((item) => item.kind === "listen")) {
    const wordBankAt = chosenProduction.findIndex((item) => item.kind === "word-bank");
    const swapAt = wordBankAt >= 0 ? wordBankAt : 0;
    const source = chosenProduction[swapAt];
    if (source && "sentence" in source && source.sentence) {
      const enTokens = tokenize(source.sentence);
      chosenProduction[swapAt] = {
        kind: "listen",
        id: source.id,
        tokens: enTokens,
        bank: buildBank(enTokens, tokenPool, rule, rand),
        sentence: source.sentence,
        isNew: false,
      };
    }
  }

  // 배치: 앞쪽은 인지 문제로 워밍업 → 짝맞추기 → 이후 산출 문제를 섞어 배치
  const warmup = chosenRecognition.slice(0, Math.ceil(chosenRecognition.length / 2));
  const rest = chosenRecognition.slice(warmup.length);
  const mixed: Exercise[] = [];
  const queueA = [...rest];
  const queueB = [...chosenProduction];
  while (queueA.length || queueB.length) {
    // 묶이는 개수를 조금씩 바꿔 레슨마다 리듬이 달라지게 한다
    const run = 1 + Math.floor(rand() * 2);
    for (let i = 0; i < run && queueB.length; i += 1) mixed.push(queueB.shift()!);
    if (queueA.length) mixed.push(queueA.shift()!);
  }

  return spreadOut([...warmup, ...matching.slice(0, wantMatch), ...mixed].slice(0, target));
}

/** 문제가 묻는 대상 — 단어 문제는 영어 단어, 문장 문제는 영어 문장 */
const subjectOf = (item: Exercise): string | null => {
  if (item.kind === "pick-image") return item.answer.en;
  if (item.kind === "pick-word") return item.promptEn ?? item.answer;
  if (item.kind === "match") return null;
  return item.sentence.en;
};

/** 같은 대상을 묻는 문제가 바로 이어 나오지 않게 뒤쪽 문제와 자리를 바꾼다 */
function spreadOut(list: Exercise[]): Exercise[] {
  const out = [...list];
  for (let i = 1; i < out.length; i += 1) {
    const before = subjectOf(out[i - 1]);
    if (!before || subjectOf(out[i]) !== before) continue;
    const swapWith = out.findIndex(
      (item, k) =>
        k > i &&
        subjectOf(item) !== before &&
        (k + 1 >= out.length || subjectOf(out[k + 1]) !== subjectOf(out[i])) &&
        (k - 1 === i || subjectOf(out[k - 1]) !== subjectOf(out[i])),
    );
    if (swapWith > 0) [out[i], out[swapWith]] = [out[swapWith], out[i]];
  }
  return out;
}

/* ---------------- 채점 ---------------- */

/* ---------------- 채점 ----------------

   듀오링고의 채점 관용을 맞춘다.
   - 축약형과 원형을 같은 답으로 본다 ("I'm" = "I am")
   - 한두 글자 오타는 정답으로 치되 철자를 짚어 준다
   아주 조금만 틀려도 하트를 깎으면 학습이 아니라 받아쓰기 시험이 된다. */

const CONTRACTIONS: [RegExp, string][] = [
  [/\bi'm\b/g, "i am"],
  [/\b(he|she|it|that|what|who|there|here)'s\b/g, "$1 is"],
  [/\b(you|we|they)'re\b/g, "$1 are"],
  [/\b(i|you|we|they)'ve\b/g, "$1 have"],
  [/\b(i|you|he|she|we|they)'ll\b/g, "$1 will"],
  [/\b(i|you|he|she|we|they)'d\b/g, "$1 would"],
  [/\blet's\b/g, "let us"],
  [/\bcan't\b/g, "can not"],
  [/\bcannot\b/g, "can not"],
  [/\bwon't\b/g, "will not"],
  // don't, isn't … — n 앞은 단어 중간이라 \b를 붙이면 걸리지 않는다
  [/n't\b/g, " not"],
];

/* 두 가지로 풀리는 축약형 — she's 는 she is 도 she has 도, I'd 는 I would 도 I had 도 된다.
   정답 쪽을 두 갈래로 모두 풀어 두면 학습자가 어느 쪽으로 풀어 써도 맞는다 */
const TWO_WAY: [RegExp, string, string][] = [
  [/\b(he|she|it|that|what|who|there|here)'s\b/, "$1 is", "$1 has"],
  [/\b(i|you|he|she|we|they)'d\b/, "$1 would", "$1 had"],
];

const readings = (answer: string): string[] => {
  let out = [answer.toLowerCase().replace(/[’‘`]/g, "'")];
  for (const [pattern, first, second] of TWO_WAY) {
    for (let guard = 0; guard < 3 && out.some((text) => pattern.test(text)); guard += 1) {
      out = out.flatMap((text) =>
        pattern.test(text) ? [text.replace(pattern, first), text.replace(pattern, second)] : [text],
      );
    }
  }
  return out;
};

export const normalize = (value: string) => {
  let text = value.toLowerCase().replace(/[’‘`]/g, "'");
  for (const [pattern, replacement] of CONTRACTIONS) text = text.replace(pattern, replacement);
  return text
    .replace(/[.,?!"“”']/g, "")
    .replace(/\s+/g, " ")
    .trim();
};

/** 두 문자열의 편집 거리 (오타 허용 판정용).
    이웃한 두 글자가 뒤바뀐 것(pateint)도 오타 하나로 센다 */
function distance(a: string, b: string, limit: number): number {
  if (a === b) return 0;
  // 길이 차이만으로 이미 허용치를 넘으면 계산할 필요가 없다
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      let cost = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cost = Math.min(cost, before[j - 2] + 1);
      }
      row[j] = cost;
    }
    before = prev;
    prev = row;
  }
  return prev[b.length];
}

/* 문장 전체 허용 오타 수 — 짧은 답은 엄격하게, 긴 문장은 길이에 비례해 너그럽게.
   예전엔 70자 문장도 두 글자까지만 봐줘서 긴 B2 문장에서 하트가 쉽게 깎였다. */
const typoBudget = (length: number) =>
  length < 6 ? 0 : length < 18 ? 1 : Math.max(2, Math.floor(length / 20));

/* 단어 하나에서 봐주는 글자 수. 세 글자 이하(in/on, he/she, a/an)는 한 글자만 달라도
   뜻이 바뀌므로 봐주지 않는다. 다섯 글자 단어에서 두 글자를 봐주면 fix/fixed 같은
   시제 실수까지 오타로 통과된다 */
const wordSlack = (word: string) => (word.length <= 3 ? 0 : word.length <= 7 ? 1 : 2);

export type Verdict = "ok" | "typo" | "no";

const compare = (expected: string, given: string): Verdict => {
  const want = normalize(expected);
  const got = normalize(given);
  if (want === got) return "ok";
  const budget = typoBudget(want.length);
  if (budget === 0) return "no";
  const wantWords = want.split(" ");
  const gotWords = got.split(" ");
  // 단어 수가 다르면 빠뜨렸거나 더 쓴 것 — 띄어쓰기 한 칸(every one)만 오타로 본다
  if (wantWords.length !== gotWords.length) return distance(want, got, 1) <= 1 ? "typo" : "no";
  let used = 0;
  for (let i = 0; i < wantWords.length; i += 1) {
    if (wantWords[i] === gotWords[i]) continue;
    const slack = wordSlack(wantWords[i]);
    const off = distance(wantWords[i], gotWords[i], slack);
    if (off > slack) return "no";
    used += off;
    if (used > budget) return "no";
  }
  return "typo";
};

export function gradeAnswer(exercise: Exercise, response: unknown): Verdict {
  switch (exercise.kind) {
    case "pick-image":
      return typeof response === "string" && response === exercise.answer.en ? "ok" : "no";
    case "pick-word":
      return typeof response === "string" && normalize(response) === normalize(exercise.answer)
        ? "ok"
        : "no";
    case "word-bank":
    case "listen": {
      // 타일을 고르는 문제라 오타가 날 수 없다 — 순서만 본다
      if (!Array.isArray(response)) return "no";
      return normalize(response.join(" ")) === normalize(exercise.tokens.join(" ")) ? "ok" : "no";
    }
    case "type-in": {
      if (typeof response !== "string") return "no";
      let best: Verdict = "no";
      for (const candidate of exercise.accept.flatMap(readings)) {
        const verdict = compare(candidate, response);
        if (verdict === "ok") return "ok";
        if (verdict === "typo") best = "typo";
      }
      return best;
    }
    case "match":
      return response === true ? "ok" : "no";
    default:
      return "no";
  }
}

/** 정답 여부만 필요할 때 */
export const grade = (exercise: Exercise, response: unknown) =>
  gradeAnswer(exercise, response) !== "no";

export function answerText(exercise: Exercise): string {
  switch (exercise.kind) {
    case "pick-image":
      return exercise.answer.en;
    case "pick-word":
      return exercise.answer;
    case "word-bank":
    case "listen":
      return exercise.tokens.join(" ");
    case "type-in":
      return exercise.accept[0];
    case "match":
      return "";
  }
}

export function promptLabel(exercise: Exercise): string {
  switch (exercise.kind) {
    case "pick-image":
      return "그림 고르기";
    case "pick-word":
      return "뜻 고르기";
    case "word-bank":
      return exercise.direction === "ko->en" ? "영어로 옮기기" : "한국어로 옮기기";
    case "type-in":
      return "직접 입력하기";
    case "listen":
      return "듣고 받아쓰기";
    case "match":
      return "짝 맞추기";
  }
}
