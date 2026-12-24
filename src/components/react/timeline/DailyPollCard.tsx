import React, { useState, useEffect } from 'react';
import type { User } from 'firebase/auth';
import { getDailyPollState, voteDailyPoll } from '../../../lib/firebaseUtils';

interface PollQuestion {
  key: string;
  question: string;
  optionAEmoji: string;
  optionALabel: string;
  optionBEmoji: string;
  optionBLabel: string;
}

const DAILY_POLL_QUESTIONS: PollQuestion[] = [
  {
    key: 'type',
    question: 'おむつはどっちのタイプが好き？',
    optionAEmoji: '🧷',
    optionALabel: 'テープタイプ派',
    optionBEmoji: '🩲',
    optionBLabel: 'パンツタイプ派',
  },
  {
    key: 'timing',
    question: 'おむつで過ごすタイミングは？',
    optionAEmoji: '🌙',
    optionALabel: 'おやすみ・夜だけ派',
    optionBEmoji: '☀️',
    optionBLabel: '日中・お休みの日も派',
  },
  {
    key: 'design',
    question: 'ときめくデザインはどっち？',
    optionAEmoji: '🧸',
    optionALabel: 'かわいい柄・キャラ派',
    optionBEmoji: '🤍',
    optionBLabel: 'シンプル真っ白派',
  },
  {
    key: 'thickness',
    question: 'おむつの履き心地、どっちが好き？',
    optionAEmoji: '☁️',
    optionALabel: 'もこもこ厚手派',
    optionBEmoji: '✨',
    optionBLabel: 'すっきり薄手派',
  },
  {
    key: 'companion',
    question: 'リトルタイムのお供といえば？',
    optionAEmoji: '🍼',
    optionALabel: '哺乳瓶・おしゃぶり派',
    optionBEmoji: '🧸',
    optionBLabel: 'ぬいぐるみ・毛布派',
  },
  {
    key: 'outfit',
    question: 'おむつの上はどうしてる？',
    optionAEmoji: '🎀',
    optionALabel: 'ロンパース・カバー着る派',
    optionBEmoji: '🧷',
    optionBLabel: 'おむつ1枚そのまま派',
  },
  {
    key: 'change',
    question: 'おむつ替えのタイミングは？',
    optionAEmoji: '💧',
    optionALabel: 'こまめに替えてさっぱり派',
    optionBEmoji: '⏳',
    optionBLabel: 'たっぷり重くなるまで派',
  },
];

function getTodayPollInfo(): { pollId: string; poll: PollQuestion } {
  // 日本時間 (JST) 基準で日替わりIDを生成
  const now = new Date();
  const jstMs = now.getTime() + 9 * 60 * 60 * 1000;
  const jstDate = new Date(jstMs);
  const yyyy = jstDate.getUTCFullYear();
  const mm = String(jstDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(jstDate.getUTCDate()).padStart(2, '0');
  const dayIndex = Math.floor(jstMs / (24 * 60 * 60 * 1000));
  const poll = DAILY_POLL_QUESTIONS[dayIndex % DAILY_POLL_QUESTIONS.length];
  return {
    pollId: `${yyyy}-${mm}-${dd}`,
    poll,
  };
}

interface DailyPollCardProps {
  currentUser: User | null;
}

export const DailyPollCard: React.FC<DailyPollCardProps> = ({ currentUser }) => {
  const [{ pollId, poll }] = useState(() => getTodayPollInfo());
  const [optionACount, setOptionACount] = useState(0);
  const [optionBCount, setOptionBCount] = useState(0);
  const [myChoice, setMyChoice] = useState<'A' | 'B' | null>(null);
  const [voting, setVoting] = useState(false);
  const [justVoted, setJustVoted] = useState(false);

  const localCacheKey = `omumofu_poll_${pollId}`;

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const state = await getDailyPollState(pollId, currentUser?.uid);
      if (!mounted) return;

      let resolvedChoice = state.myChoice;
      if (!resolvedChoice && typeof window !== 'undefined') {
        const cached = window.localStorage.getItem(localCacheKey);
        if (cached === 'A' || cached === 'B') {
          resolvedChoice = cached;
        }
      }
      setOptionACount(state.optionACount);
      setOptionBCount(state.optionBCount);
      setMyChoice(resolvedChoice);
    };
    load();
    return () => {
      mounted = false;
    };
  }, [pollId, currentUser?.uid, localCacheKey]);

  const handleVote = async (choice: 'A' | 'B') => {
    if (voting || myChoice) return;

    if (!currentUser) {
      window.location.href = '/login?next=%2Ftimeline%23daily-poll';
      return;
    }

    setVoting(true);
    try {
      const result = await voteDailyPoll(pollId, currentUser.uid, choice);
      setOptionACount(result.optionACount);
      setOptionBCount(result.optionBCount);
      setMyChoice(result.myChoice);
      setJustVoted(true);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(localCacheKey, result.myChoice);
      }
    } catch (err) {
      console.warn('Firestore poll write fallback to local optimistic state:', err);
      // 万が一ルール未反映環境でもUI体験を止めないフォールバック
      setOptionACount(prev => (choice === 'A' ? prev + 1 : prev));
      setOptionBCount(prev => (choice === 'B' ? prev + 1 : prev));
      setMyChoice(choice);
      setJustVoted(true);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(localCacheKey, choice);
      }
    } finally {
      setVoting(false);
    }
  };

  const totalVotes = optionACount + optionBCount;
  const percentA = totalVotes > 0 ? Math.round((optionACount / totalVotes) * 100) : 50;
  const percentB = totalVotes > 0 ? 100 - percentA : 50;

  return (
    <section
      id="daily-poll"
      aria-label="今日の2択アンケート"
      style={{
        background: 'linear-gradient(135deg, #fff7fb 0%, var(--mint) 100%)',
        border: '2px dashed #ff9ebb',
        borderRadius: '22px',
        padding: '22px 20px',
        marginBottom: '32px',
        boxShadow: '0 6px 20px rgba(236, 112, 166, 0.12)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
        <span
          style={{
            background: 'var(--rose)',
            color: '#fff',
            fontSize: '0.78rem',
            fontWeight: 'bold',
            padding: '4px 12px',
            borderRadius: '9999px',
          }}
        >
          今日の二択
        </span>
        <span style={{ fontSize: '0.8rem', color: 'var(--teal)', fontWeight: 'bold' }}>
          🔒 完全匿名（誰が投票したかは公開されません）
        </span>
      </div>

      <h2 style={{ fontFamily: 'var(--hand)', fontSize: '1.25rem', color: 'var(--ink)', margin: '8px 0 16px', textAlign: 'center' }}>
        Q. {poll.question}
      </h2>

      {!myChoice ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
          <button
            type="button"
            disabled={voting}
            onClick={() => handleVote('A')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '15px 16px',
              borderRadius: '16px',
              border: '2px solid #ffb3cc',
              background: '#ffffff',
              color: 'var(--rose)',
              fontSize: '1.05rem',
              fontWeight: 'bold',
              cursor: voting ? 'wait' : 'pointer',
              boxShadow: '0 3px 10px rgba(255, 179, 204, 0.25)',
              transition: 'transform 0.15s ease',
            }}
          >
            <span style={{ fontSize: '1.35rem' }}>{poll.optionAEmoji}</span>
            <span>{poll.optionALabel}</span>
          </button>

          <button
            type="button"
            disabled={voting}
            onClick={() => handleVote('B')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '15px 16px',
              borderRadius: '16px',
              border: '2px solid var(--mint-line)',
              background: '#ffffff',
              color: 'var(--teal)',
              fontSize: '1.05rem',
              fontWeight: 'bold',
              cursor: voting ? 'wait' : 'pointer',
              boxShadow: '0 3px 10px rgba(181, 228, 150, 0.25)',
              transition: 'transform 0.15s ease',
            }}
          >
            <span style={{ fontSize: '1.35rem' }}>{poll.optionBEmoji}</span>
            <span>{poll.optionBLabel}</span>
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Option A result bar */}
          <div
            style={{
              position: 'relative',
              background: '#ffffff',
              border: myChoice === 'A' ? '2px solid var(--rose)' : '1.5px solid #ffd8e6',
              borderRadius: '14px',
              padding: '12px 16px',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                width: `${percentA}%`,
                background: 'rgba(255, 182, 209, 0.35)',
                transition: 'width 0.4s ease',
              }}
            />
            <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 'bold', color: 'var(--ink)' }}>
              <span>
                {poll.optionAEmoji} {poll.optionALabel} {myChoice === 'A' && <span style={{ color: 'var(--rose)', fontSize: '0.82rem' }}>（あなたの投票✓）</span>}
              </span>
              <span style={{ color: 'var(--rose)' }}>
                {percentA}%（{optionACount}票）
              </span>
            </div>
          </div>

          {/* Option B result bar */}
          <div
            style={{
              position: 'relative',
              background: '#ffffff',
              border: myChoice === 'B' ? '2px solid #7ab839' : '1.5px solid #d5efc4',
              borderRadius: '14px',
              padding: '12px 16px',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                width: `${percentB}%`,
                background: 'rgba(181, 228, 150, 0.35)',
                transition: 'width 0.4s ease',
              }}
            />
            <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 'bold', color: 'var(--ink)' }}>
              <span>
                {poll.optionBEmoji} {poll.optionBLabel} {myChoice === 'B' && <span style={{ color: '#5c9c24', fontSize: '0.82rem' }}>（あなたの投票✓）</span>}
              </span>
              <span style={{ color: 'var(--teal)' }}>
                {percentB}%（{optionBCount}票）
              </span>
            </div>
          </div>

          {justVoted && (
            <p style={{ textAlign: 'center', margin: '4px 0 0', fontSize: '0.92rem', color: '#d36ba6', fontWeight: 'bold' }}>
              🎉 投票ありがとう！よかったら下の投稿にも「いいね♡」を押して交流してみよう🧸
            </p>
          )}
        </div>
      )}

      {!currentUser && !myChoice && (
        <p style={{ textAlign: 'center', margin: '10px 0 0', fontSize: '0.82rem', color: '#8a7b77' }}>
          投票するにはGoogleアカウントでログインしてね🧸
        </p>
      )}
    </section>
  );
};
