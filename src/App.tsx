import { useMemo, useState } from "react";

// ─────────────────────────────────────────────────────────────
// 작은 유틸: 시드 기반 난수 (mulberry32)
function mulberry32(seed: number) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// 토큰 분리: 단어(유니코드 \w) | 비단어(공백, 구두점 등)
const tokenize = (text: string): string[] => {
  return text.match(/[\p{L}\p{N}_]+|[^\p{L}\p{N}_]+/gu) ?? [text];
};

// 기존: /^\w+$/u
const isWord = (tok: string) => /^[\p{L}\p{N}_]+$/u.test(tok);


// n개 무작위 선택(중복 없음)
function sampleUnique<T>(arr: T[], n: number, rand: () => number) {
  const idx = Array.from({ length: arr.length }, (_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, n).map((i) => arr[i]);
}

// 마스킹 결과 타입
interface MaskResult {
  masked: string;
  maskedIndices: number[]; // 토큰 인덱스 중 가려진 단어 위치
  tokens: string[];
  answers: string[]; // 가려진 정답 단어들(원형) — 순서대로
}

function maskByRatio(text: string, ratio: number, seed?: number, minLen = 1): MaskResult {
  const tokens = tokenize(text);
  const wordPositions: number[] = [];
  tokens.forEach((tok, i) => {
    if (isWord(tok) && tok.length >= minLen) wordPositions.push(i);
  });
  if (wordPositions.length === 0) return { masked: text, maskedIndices: [], tokens, answers: [] };

  let nToMask = Math.round(wordPositions.length * ratio);
  nToMask = Math.max(1, Math.min(nToMask, wordPositions.length));

  const rand = seed == null ? Math.random : mulberry32(seed);
  const chosen = sampleUnique(wordPositions, nToMask, rand).sort((a,b)=>a-b);
  const chosenSet = new Set(chosen);

  const maskedTokens = tokens.map((tok, i) => (chosenSet.has(i) ? "_".repeat(tok.length) : tok));
  const answers = chosen.map((i) => tokens[i]);
  return { masked: maskedTokens.join(""), maskedIndices: chosen, tokens, answers };
}

// 채점 로직
type GradeItem = { idx: number; expected: string; got: string | undefined; correct: boolean };
function gradeAnswers(expectedList: string[], userInput: string, opts?: { caseSensitive?: boolean }) {
  const { caseSensitive = false } = opts || {};
  const user = userInput.trim() ? userInput.trim().split(/\s+/) : [];
  const norm = (s: string) => (caseSensitive ? s : s.toLocaleLowerCase());
  const n = Math.max(expectedList.length, user.length);
  const items: GradeItem[] = [];
  let correct = 0;
  for (let i = 0; i < n; i++) {
    const exp = expectedList[i];
    const got = user[i];
    const ok = exp != null && got != null && norm(exp) === norm(got);
    if (ok) correct++;
    items.push({ idx: i + 1, expected: exp, got, correct: !!ok });
  }
  return {
    total: expectedList.length,
    answered: user.length,
    correct,
    accuracy: expectedList.length ? Math.round((correct / expectedList.length) * 100) : 0,
    items,
  };
}

export default function App() {
  const [input, setInput] = useState(
    "We had a meeting yesterday. Important decisions were made at the meeting! 한글도 잘 가려집니다."
  );
  const [ratio, setRatio] = useState(0.35);
  const [seedStr, setSeedStr] = useState<string>("42");
  const [minLen, setMinLen] = useState(1); // 아주 짧은 조사/기호를 남기고 싶다면 2~3으로
  const [answerInput, setAnswerInput] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [graded, setGraded] = useState<null | ReturnType<typeof gradeAnswers>>(null);

  const seed = useMemo(() => {
    const n = Number(seedStr);
    return Number.isFinite(n) ? Math.floor(n) : undefined;
  }, [seedStr]);

  const { masked, maskedIndices, tokens, answers } = useMemo(
    () => maskByRatio(input, ratio, seed, minLen),
    [input, ratio, seed, minLen]
  );

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      alert("복사했습니다 ✨");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
      alert("복사했습니다 ✨");
    }
  };

  const revealMasked = () => {
    const setIdx = new Set(maskedIndices);
    const revealed = tokens.map((t, i) => (setIdx.has(i) ? `[${t}]` : t)).join("");
    return revealed;
  };

  const answerKeySpaceSeparated = answers.join(" ");

  const onGrade = () => {
    const report = gradeAnswers(answers, answerInput, { caseSensitive });
    setGraded(report);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-100 text-neutral-900 p-6">
      <div className="mx-auto grid gap-8" style={{ maxWidth: "1080px" }}>
        <header className="flex items-center justify-between bg-white/70 backdrop-blur-sm rounded-2xl p-4 shadow">
          <h1 className="text-3xl font-extrabold text-blue-700">단어 가리기 연습기 · Ratio</h1>
          <div className="text-sm text-neutral-500">전체 단어 중 비율로 무작위 마스킹 + 채점</div>
        </header>

        {/* 입력 카드 */}
        <section className="bg-white rounded-2xl shadow-lg p-6 grid gap-4 border border-neutral-200" style={{ backdropFilter: "saturate(140%) blur(3px)" }}>
          <label className="text-sm font-semibold text-neutral-700">입력 문장</label>
          <textarea
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              const el = e.currentTarget;
              el.style.height = "auto";
              el.style.height = Math.min(el.scrollHeight, window.innerHeight * 0.8) + "px";
            }}
            style={{
              minHeight: "55vh",
              height: "60vh",
              fontSize: "1.05rem",
              lineHeight: 1.6,
              padding: "1rem",
              borderRadius: "14px",
              border: "1px solid #d1d5db",
              boxShadow: "inset 0 1px 2px rgba(0,0,0,0.06)",
            }}
            className="w-full rounded-xl border border-neutral-300 p-4 text-base leading-relaxed focus:outline-none focus:ring-4 focus:ring-blue-400 shadow-inner"
            placeholder="여기에 암기할 문장을 붙여넣으세요"
          />

          <div className="grid gap-6 md:grid-cols-3">
            <div className="flex flex-col gap-2">
              <label className="text-sm font-semibold">가릴 비율: <span className="font-mono">{Math.round(ratio * 100)}%</span></label>
              <input
                type="range"
                min={0.05}
                max={0.95}
                step={0.05}
                value={ratio}
                onChange={(e) => setRatio(parseFloat(e.target.value))}
                className="accent-blue-600"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-sm font-semibold">시드(선택):</label>
              <input
                value={seedStr}
                onChange={(e) => setSeedStr(e.target.value)}
                placeholder="예: 42"
                className="rounded-xl border border-neutral-300 p-2 shadow-sm"
              />
              <div className="flex gap-2 text-xs text-neutral-600">
                <button
                  onClick={() => setSeedStr(String(Math.floor(Math.random() * 1e9)))}
                  className="px-3 py-1.5 rounded-lg border border-neutral-300 hover:bg-neutral-50 shadow-sm"
                >랜덤 시드</button>
                <button
                  onClick={() => setSeedStr("")}
                  className="px-3 py-1.5 rounded-lg border border-neutral-300 hover:bg-neutral-50 shadow-sm"
                >시드 해제</button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-sm font-semibold">최소 단어 길이</label>
              <input
                type="number"
                min={1}
                max={10}
                value={minLen}
                onChange={(e) => setMinLen(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                className="rounded-xl border border-neutral-300 p-2 shadow-sm"
              />
              <p className="text-xs text-neutral-500">이 길이 미만 단어는 마스킹 대상에서 제외</p>
            </div>
          </div>
        </section>

        {/* 출력 카드 */}
        <section className="bg-white rounded-2xl shadow-lg p-6 grid gap-4 border border-neutral-200" style={{ backdropFilter: "saturate(140%) blur(3px)" }}>
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="text-xl font-bold text-blue-700">결과</h2>
            <div className="flex gap-3">
              <button onClick={() => copy(masked)} className="px-4 py-2 rounded-xl border border-neutral-300 hover:bg-blue-50 text-blue-700 shadow-sm">가린 문장 복사</button>
              <button onClick={() => copy(revealMasked())} className="px-4 py-2 rounded-xl border border-neutral-300 hover:bg-purple-50 text-purple-700 shadow-sm">정답 표시본 복사</button>
              <button onClick={() => copy(answerKeySpaceSeparated)} className="px-4 py-2 rounded-xl border border-neutral-300 hover:bg-green-50 text-green-700 shadow-sm">정답 키(스페이스) 복사</button>
            </div>
          </div>

          <div
            style={{ minHeight: "24vh", fontSize: "1.05rem", lineHeight: 1.6, padding: "1rem" }}
            className="rounded-xl border border-neutral-300 bg-neutral-50 p-4 font-mono whitespace-pre-wrap break-words shadow-inner"
          >
            {masked}
          </div>

          <details className="mt-2">
            <summary className="cursor-pointer text-sm text-neutral-600">정답 보기 (가린 단어 대괄호로 표시)</summary>
            <div className="mt-2 rounded-xl border border-neutral-300 bg-neutral-50 p-4 font-mono whitespace-pre-wrap break-words shadow-inner">
              {revealMasked()}
            </div>
          </details>
        </section>

        {/* 채점 카드 */}
        <section className="bg-white rounded-2xl shadow-lg p-6 grid gap-4 border border-neutral-200" style={{ backdropFilter: "saturate(140%) blur(3px)" }}>
          <h3 className="text-lg font-semibold">채점</h3>
          <p className="text-sm text-neutral-600">가려진 단어들을 <b>공백으로 구분</b>해서 순서대로 입력하세요. (총 {answers.length}개)</p>
          <input
            value={answerInput}
            onChange={(e) => setAnswerInput(e.target.value)}
            placeholder="예: We had meeting yesterday"
            className="rounded-xl border border-neutral-300 p-3 shadow-sm"
          />
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <input type="checkbox" checked={caseSensitive} onChange={(e)=>setCaseSensitive(e.target.checked)} />
              대소문자 구분
            </label>
            <button onClick={onGrade} className="px-4 py-2 rounded-xl border border-neutral-300 hover:bg-neutral-50 shadow-sm">채점하기</button>
          </div>

          {graded && (
            <div className="grid gap-3 mt-2">
              <div className="text-sm">
                정답 {graded.correct}/{graded.total}개 — 정확도 <b>{graded.accuracy}%</b>
                <span className="text-neutral-500"> (입력 {graded.answered}개)</span>
              </div>
              <div className="rounded-xl border border-neutral-200 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-neutral-50">
                    <tr>
                      <th className="px-3 py-2 text-left w-14">#</th>
                      <th className="px-3 py-2 text-left">정답</th>
                      <th className="px-3 py-2 text-left">내 답</th>
                      <th className="px-3 py-2 text-left">결과</th>
                    </tr>
                  </thead>
                  <tbody>
                    {graded.items.map((it) => (
                      <tr key={it.idx} className="border-t">
                        <td className="px-3 py-2">{it.idx}</td>
                        <td className="px-3 py-2 font-mono">{it.expected ?? ""}</td>
                        <td className="px-3 py-2 font-mono">{it.got ?? <span className="text-neutral-400">(미입력)</span>}</td>
                        <td className="px-3 py-2">{it.correct ? "✅" : "❌"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {/* 팁 */}
        <section className="text-sm text-neutral-700 grid gap-1 bg-white/60 backdrop-blur-sm rounded-2xl p-4 border border-neutral-200 shadow">
          <p>✨ 한/영/숫자 모두 단어로 취급합니다 (정규식 <code>\w</code> 기반). 하이픈·따옴표 등은 비단어로 남습니다.</p>
          <p>✨ <b>정답 키(스페이스) 복사</b> 버튼으로 가려진 단어 목록을 그대로 받을 수 있습니다.</p>
          <p>✨ 같은 시드를 사용하면 항상 동일한 마스킹 결과를 얻습니다.</p>
        </section>
      </div>
    </div>
  );
}
