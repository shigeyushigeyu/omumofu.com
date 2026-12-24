import React, { useState, useEffect, useRef } from 'react';
import { Camera, Save, Loader2, LogIn, Sparkles, RefreshCw, ArrowRight, ShieldCheck } from 'lucide-react';
import { linkWithPopup } from 'firebase/auth';
import { googleProvider } from '../../lib/firebase';
import { uploadImageToR2 } from '../../lib/uploadUtils';
import { ensureUserProfile, updateUserProfile } from '../../lib/firebaseUtils';
import { DEFAULT_AVATAR_PRESETS, generateRandomIdentity } from '../../lib/defaultProfile';
import type { UserProfile } from '../../types/schema';
import { useAuth } from '../../hooks/useAuth';
import { KOKORO_OPTIONS, TOKIMEKI_OPTIONS, KOKORO_CATEGORIES } from '../../data/profileOptions';

export const ProfileEditor: React.FC = () => {
  const { currentUser, loading: authLoading } = useAuth();
  const [profile, setProfile] = useState<Partial<UserProfile>>({
    displayName: '',
    bio: '',
    profileImageUrl: '/assets/avatars/penguin.svg',
    tags: [],
    kokoro: '',
    tokimeki: [],
    privacySettings: { searchable: true, chatAcceptance: 'all' }
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isWelcomeOnboarding, setIsWelcomeOnboarding] = useState(false);
  const [showNextActionPrompt, setShowNextActionPrompt] = useState(false);
  const [linkingAccount, setLinkingAccount] = useState(false);
  const [tagInput, setTagInput] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const nextActionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('welcome') === '1') {
        setIsWelcomeOnboarding(true);
      }
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;

    if (!currentUser) {
      setLoading(false);
      return;
    }

    const fetchOrCreateProfile = async () => {
      try {
        // Google本名(currentUser.displayName)は絶対に使用せず、未作成ならランダム仮名＋初期アイコンで自動生成
        const { profile: ensuredProfile, isNewlyCreated } = await ensureUserProfile(currentUser.uid);
        setProfile(ensuredProfile);
        if (isNewlyCreated) {
          setIsWelcomeOnboarding(true);
        }
      } catch (err) {
        console.error(err);
        setError('プロフィールの読み込みに失敗しました');
      } finally {
        setLoading(false);
      }
    };
    fetchOrCreateProfile();
  }, [currentUser, authLoading]);

  const handleRerollPseudonym = () => {
    const next = generateRandomIdentity();
    setProfile(prev => ({
      ...prev,
      displayName: next.displayName,
    }));
  };

  const handleSelectPresetAvatar = async (presetUrl: string) => {
    setProfile(prev => ({ ...prev, profileImageUrl: presetUrl }));
    if (!currentUser) return;
    try {
      await updateUserProfile(currentUser.uid, { profileImageUrl: presetUrl });
    } catch (err) {
      console.error('Failed to save preset avatar:', err);
    }
  };

  const handleLinkGoogleForGuest = async () => {
    if (!currentUser || !currentUser.isAnonymous) return;
    try {
      setLinkingAccount(true);
      setError(null);
      await linkWithPopup(currentUser, googleProvider);
      setSuccess('アカウント連携が完了しました！（仮名プロフィールはそのまま引き継がれています）');
    } catch (err: any) {
      console.error('Account link error:', err);
      if (err?.code === 'auth/credential-already-in-use') {
        setError('このGoogleアカウントは既に別のおむもふデータと連携されています。');
      } else if (err?.code !== 'auth/popup-closed-by-user') {
        setError('アカウント連携に失敗しました。');
      }
    } finally {
      setLinkingAccount(false);
    }
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;

    const previewUrl = URL.createObjectURL(file);
    setProfile(prev => ({ ...prev, profileImageUrl: previewUrl }));

    try {
      setSaving(true);
      setError(null);
      setSuccess(null);
      const { publicUrl } = await uploadImageToR2(file, `avatars/${currentUser.uid}`);
      setProfile(prev => ({ ...prev, profileImageUrl: publicUrl }));
      await updateUserProfile(currentUser.uid, { profileImageUrl: publicUrl });
      setSuccess('プロフィール画像を更新しました！');
    } catch (err: any) {
      console.error(err);
      setError('画像のアップロードに失敗しました');
    } finally {
      setSaving(false);
      setTimeout(() => setSuccess(null), 3000);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      const fallbackIdentity = generateRandomIdentity();
      const safeDisplayName = (profile.displayName ?? '').trim() || fallbackIdentity.displayName;
      const safeAvatarUrl = profile.profileImageUrl || fallbackIdentity.profileImageUrl;

      const dataToUpdate = {
        displayName: safeDisplayName,
        profileImageUrl: safeAvatarUrl,
        bio: profile.bio ?? '',
        tags: profile.tags ?? [],
        kokoro: profile.kokoro ?? '',
        tokimeki: profile.tokimeki ?? [],
        privacySettings: profile.privacySettings ?? { searchable: true, chatAcceptance: 'all' }
      };

      await updateUserProfile(currentUser.uid, dataToUpdate);
      setProfile(prev => ({ ...prev, displayName: safeDisplayName, profileImageUrl: safeAvatarUrl }));
      setSuccess('プロフィールを保存しました！🎉');
      setShowNextActionPrompt(true);

      setTimeout(() => {
        nextActionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    } catch (err) {
      console.error(err);
      setError('保存に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTag = () => {
    const newTag = tagInput.trim();
    if (!newTag) return;

    const newTags = newTag.split(',').map(t => t.trim()).filter(Boolean);
    setProfile(prev => {
      const currentTags = prev.tags || [];
      const combined = [...currentTags, ...newTags];
      return { ...prev, tags: Array.from(new Set(combined)) };
    });
    setTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setProfile(prev => ({
      ...prev,
      tags: (prev.tags || []).filter(t => t !== tagToRemove)
    }));
  };

  const toggleTokimeki = (id: string) => {
    setProfile(prev => {
      const current = prev.tokimeki || [];
      if (current.includes(id)) {
        return { ...prev, tokimeki: current.filter(t => t !== id) };
      } else {
        return { ...prev, tokimeki: [...current, id] };
      }
    });
  };

  if (authLoading || loading) {
    return <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}><Loader2 className="animate-spin" color="#ffc0cb" size={32} /></div>;
  }

  if (!currentUser) {
    return (
      <div className="profile-card" style={{ textAlign: 'center' }}>
        <LogIn size={48} color="#ffc0cb" style={{ margin: '0 auto 1rem' }} />
        <h2 className="room-title">ログインが必要です</h2>
        <p style={{ color: '#888', marginBottom: '1.2rem' }}>プロフィールを編集するにはGoogleアカウントでログインしてください。</p>
        <a
          href="/login"
          className="save-btn"
          style={{ textDecoration: 'none', padding: '10px 26px', display: 'inline-block', borderRadius: '9999px' }}
        >
          ログインページへ
        </a>
      </div>
    );
  }

  return (
    <div className="profile-card">
      {/* 初回ログイン時の安心ウェルカムバナー */}
      {isWelcomeOnboarding && (
        <div
          style={{
            background: 'linear-gradient(135deg, #fff5f9 0%, #f3fbf0 100%)',
            border: '2px dashed #ff9ebb',
            borderRadius: '18px',
            padding: '18px 20px',
            marginBottom: '22px',
            textAlign: 'left',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#d36ba6', fontWeight: 'bold', fontSize: '1.08rem', marginBottom: '6px' }}>
            <ShieldCheck size={22} color="#5aa632" />
            <span>ようこそ！匿名仮名プロフィールを自動作成しました🧸</span>
          </div>
          <p style={{ margin: '0 0 12px', fontSize: '0.92rem', color: '#5d5350', lineHeight: 1.65 }}>
            Google等の<strong>本名やメールアドレスは一切公開されません</strong>。現在は仮名「<strong>{profile.displayName}</strong>」がセットされています。<br />
            このままですぐ遊ぶことも、好きな名前・プロフィールに変えて保存することもできます！
          </p>
          <a
            href="/timeline#daily-poll"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: '#ec70a6',
              color: '#ffffff',
              textDecoration: 'none',
              fontWeight: 'bold',
              fontSize: '0.92rem',
              padding: '9px 18px',
              borderRadius: '9999px',
              boxShadow: '0 3px 10px rgba(236, 112, 166, 0.25)',
            }}
          >
            🗳️ このまま今日の2択アンケートに1タップ投票してみる
            <ArrowRight size={16} />
          </a>
        </div>
      )}

      {/* 匿名ゲスト中の引き継ぎ案内 */}
      {currentUser.isAnonymous && (
        <div
          style={{
            background: '#fffaf0',
            border: '1.5px solid #ffe0a3',
            borderRadius: '14px',
            padding: '12px 16px',
            marginBottom: '20px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div style={{ fontSize: '0.86rem', color: '#7a5d26', textAlign: 'left', flex: '1 1 240px' }}>
            🧸 現在<strong>匿名ゲスト体験モード</strong>です。端末を変えてもデータを残したい場合はアカウント連携できます（本名は公開されません）。
          </div>
          <button
            type="button"
            onClick={handleLinkGoogleForGuest}
            disabled={linkingAccount}
            style={{
              background: '#4285f4',
              color: '#fff',
              border: 'none',
              borderRadius: '9999px',
              padding: '7px 15px',
              fontSize: '0.82rem',
              fontWeight: 'bold',
              cursor: 'pointer',
            }}
          >
            {linkingAccount ? '連携中…' : 'Googleでデータを保存'}
          </button>
        </div>
      )}

      <div className="user-header">
        <h1 className="room-title">プロフィール設定</h1>
        <div style={{ marginTop: '14px', display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <a
            href="/timeline#daily-poll"
            className="save-btn"
            style={{ textDecoration: 'none', padding: '8px 22px', fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            🎀 タイムラインを見る
          </a>
          <a
            href="/chat"
            className="save-btn"
            style={{ textDecoration: 'none', padding: '8px 22px', fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            💬 チャット一覧
          </a>
          <a
            href="/users"
            className="logout-btn"
            style={{ textDecoration: 'none', padding: '8px 22px', fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            🍼 おともだちを探す
          </a>
        </div>
      </div>

      {error && <p className="status-text error">{error}</p>}
      {success && <p className="status-text success">{success}</p>}

      {/* 保存完了後の「最初の1アクション」誘導カード */}
      {showNextActionPrompt && (
        <div
          ref={nextActionRef}
          style={{
            background: 'linear-gradient(135deg, #ffeef5 0%, #fff8e8 100%)',
            border: '2.5px solid #ec70a6',
            borderRadius: '20px',
            padding: '22px 20px',
            margin: '18px 0 24px',
            textAlign: 'center',
            boxShadow: '0 8px 24px rgba(236, 112, 166, 0.2)',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#d36ba6', fontWeight: 'bold', fontSize: '1.15rem', marginBottom: '8px' }}>
            <Sparkles size={22} color="#ec70a6" />
            <span>準備ばっちり！最初の1アクションをやってみよう🎉</span>
          </div>
          <p style={{ color: '#5c4d4a', fontSize: '0.95rem', margin: '0 0 16px', lineHeight: 1.6 }}>
            文章を書かなくても大丈夫！<br />
            <strong>まずは今日の2択アンケートに1タップで投票してみよう！</strong>（完全匿名）
          </p>
          <a
            href="/timeline#daily-poll"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              background: 'linear-gradient(135deg, #ff85b3 0%, #e05397 100%)',
              color: '#ffffff',
              textDecoration: 'none',
              fontWeight: 'bold',
              fontSize: '1.05rem',
              padding: '13px 26px',
              borderRadius: '9999px',
              boxShadow: '0 5px 15px rgba(224, 83, 151, 0.35)',
            }}
          >
            🗳️ 今日の2択アンケートに1タップで投票する！
            <ArrowRight size={18} />
          </a>
        </div>
      )}

      {/* アバターアップロード & 初期アイコンプリセット選択 */}
      <div className="avatar-upload-container">
        <div className="avatar-preview" onClick={() => fileInputRef.current?.click()}>
          {profile.profileImageUrl ? (
            <img src={profile.profileImageUrl} alt="Avatar" />
          ) : (
            <span style={{ color: '#d36ba6', fontSize: '0.9rem', fontWeight: 'bold' }}>No Image</span>
          )}
          <div className="avatar-overlay">
            <Camera color="white" size={40} />
          </div>
        </div>
        <input
          type="file"
          ref={fileInputRef}
          style={{ display: 'none' }}
          accept="image/*"
          onChange={handleImageChange}
          disabled={saving}
        />
        <div className="avatar-hint">タップして自分の画像をアップロード、または下の動物アイコンを選択</div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap', marginTop: '12px' }}>
          {DEFAULT_AVATAR_PRESETS.map(preset => {
            const isCurrent = profile.profileImageUrl === preset.url;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPresetAvatar(preset.url)}
                title={`${preset.animalLabel}アイコンを選ぶ`}
                style={{
                  width: '46px',
                  height: '46px',
                  padding: '2px',
                  borderRadius: '50%',
                  border: isCurrent ? '3px solid #ec70a6' : '1.5px solid #ffd4e0',
                  background: '#ffffff',
                  cursor: 'pointer',
                  overflow: 'hidden',
                  transition: 'transform 0.15s ease',
                }}
              >
                <img src={preset.url} alt={preset.animalLabel} style={{ width: '100%', height: '100%', borderRadius: '50%', display: 'block' }} />
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleSave} className="profile-form">
        <div className="form-group card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
            <label className="section-label" style={{ marginBottom: 0 }}>ディスプレイネーム（ニックネーム）</label>
            <button
              type="button"
              onClick={handleRerollPseudonym}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                background: '#fff0f6',
                color: '#d36ba6',
                border: '1.5px dashed #ff9ebb',
                borderRadius: '9999px',
                padding: '5px 12px',
                fontSize: '0.82rem',
                fontWeight: 'bold',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={14} />
              別の仮名をランダム生成
            </button>
          </div>
          <p className="section-desc" style={{ marginTop: 0, marginBottom: '10px', fontSize: '0.84rem', color: '#5aa632' }}>
            🔒 Google等の本名は使われません。ランダム仮名のままでも、好きなニックネームに書き換えてもOKです。
          </p>
          <input
            type="text"
            required
            value={profile.displayName || ''}
            onChange={(e) => setProfile(prev => ({ ...prev, displayName: e.target.value }))}
            placeholder="例：ふわふわペンギン#104"
            maxLength={50}
          />
        </div>

        <div className="form-group card">
          <label className="section-label">簡単な自己紹介（任意）</label>
          <textarea
            rows={4}
            value={profile.bio || ''}
            onChange={(e) => setProfile(prev => ({ ...prev, bio: e.target.value }))}
            placeholder="自己紹介やリトルとして好きなことを書いてね（あとからでもOK！）"
            maxLength={500}
          />
        </div>

        <div className="form-group card">
          <h2 className="section-label">こころのすがた (自認タイプ)</h2>
          <p className="section-desc">あなたに一番しっくりくるすがたを1つ選んでね。</p>

          {KOKORO_CATEGORIES.map(cat => (
            <div key={cat} className="category-group">
              <h3 className="category-title">{cat}</h3>
              <div className="options-grid">
                {KOKORO_OPTIONS.filter(opt => opt.category === cat).map(opt => {
                  const isSelected = profile.kokoro === opt.id;
                  return (
                    <label key={opt.id} className="option-card radio-label">
                      <input
                        type="radio"
                        name="kokoro"
                        value={opt.id}
                        checked={isSelected}
                        onChange={() => setProfile(prev => ({ ...prev, kokoro: opt.id }))}
                      />
                      <span className="option-content">
                        <strong className="option-title">{opt.label}</strong>
                        <span className="option-desc">{opt.desc}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="form-group card">
          <h2 className="section-label">ときめきスタイル (フェチ・嗜好)</h2>
          <p className="section-desc">あなたがときめく・好きなスタイルを選んでね（複数選択可）。</p>

          <div className="options-grid">
            {TOKIMEKI_OPTIONS.map(opt => {
              const isSelected = profile.tokimeki?.includes(opt.id);
              return (
                <label key={opt.id} className="option-card checkbox-label">
                  <input
                    type="checkbox"
                    checked={isSelected || false}
                    onChange={() => toggleTokimeki(opt.id)}
                  />
                  <span className="option-content">
                    <strong className="option-title">{opt.label}</strong>
                    <span className="option-desc">{opt.desc}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="form-group card">
          <h2 className="section-label">プライバシーとタグ設定</h2>
          <p className="section-desc">好きなものや興味のあるタグを追加してね</p>

          <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddTag();
                }
              }}
              placeholder="おむつ, ぬいぐるみ, 映画"
              maxLength={20}
              style={{ flex: 1, marginBottom: 0 }}
            />
            <button
              type="button"
              onClick={handleAddTag}
              className="save-btn"
              style={{ width: 'auto', padding: '0 20px', borderRadius: '12px' }}
            >
              追加
            </button>
          </div>

          {profile.tags && profile.tags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '25px' }}>
              {profile.tags.map(tag => (
                <span key={tag} style={{
                  background: '#fffafc',
                  border: '1px solid #ffc0cb',
                  padding: '6px 14px',
                  borderRadius: '9999px',
                  fontSize: '0.95rem',
                  color: '#d36ba6',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontWeight: 'bold'
                }}>
                  #{tag}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#f78fb3',
                      cursor: 'pointer',
                      fontSize: '1.2rem',
                      padding: 0,
                      lineHeight: 1,
                      marginLeft: '2px'
                    }}
                  >
                    &times;
                  </button>
                </span>
              ))}
            </div>
          )}

          <h3 style={{ fontSize: '1.05rem', color: '#a05585', fontWeight: 'bold', marginBottom: '10px' }}>検索・一覧表示の許可</h3>
          <p className="section-desc">オンにすると、他のユーザーがあなたを見つけやすくなります。</p>
          <label className="option-card checkbox-label" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '15px', marginBottom: '20px' }}>
            <input
              type="checkbox"
              checked={profile.privacySettings?.searchable ?? true}
              onChange={(e) => setProfile(prev => ({
                ...prev,
                privacySettings: {
                  searchable: e.target.checked,
                  chatAcceptance: prev.privacySettings?.chatAcceptance ?? 'all'
                }
              }))}
            />
            <span className="option-content">
              <strong className="option-title">プロフィールを公開して検索を許可する</strong>
            </span>
          </label>

          <h3 style={{ fontSize: '1.05rem', color: '#a05585', fontWeight: 'bold', marginBottom: '10px' }}>チャットの受付設定</h3>
          <p className="section-desc">オンにすると、他のおともだちからあなたへチャットを送れるようになります。</p>
          <label className="option-card checkbox-label" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '15px' }}>
            <input
              type="checkbox"
              checked={(profile.privacySettings?.chatAcceptance ?? 'all') !== 'none'}
              onChange={(e) => setProfile(prev => ({
                ...prev,
                privacySettings: {
                  searchable: prev.privacySettings?.searchable ?? true,
                  chatAcceptance: e.target.checked ? 'all' : 'none'
                }
              }))}
            />
            <span className="option-content">
              <strong className="option-title">おともだちからのチャットを受け付ける</strong>
            </span>
          </label>
        </div>

        <div className="form-actions" style={{ display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
          <button
            type="submit"
            disabled={saving}
            className="save-btn"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '1 1 220px' }}
          >
            {saving ? <Loader2 className="animate-spin" size={20} style={{ marginRight: '8px' }} /> : <Save size={20} style={{ marginRight: '8px' }} />}
            保存してタイムラインへ進む
          </button>
          <button
            type="button"
            onClick={() => {
              import('../../lib/firebase').then(({ auth }) => {
                import('firebase/auth').then(({ signOut }) => {
                  signOut(auth).then(() => {
                    window.location.href = '/login';
                  });
                });
              });
            }}
            className="logout-btn"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '1 1 140px' }}
          >
            ログアウト
          </button>
        </div>
      </form>
    </div>
  );
};
