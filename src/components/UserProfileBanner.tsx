import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Trash2,
  Upload,
  User,
  ShieldCheck,
  X,
  Check,
  AlertTriangle,
  RefreshCw,
  Send,
} from 'lucide-react';
import { UserRole } from '../types';
import { getRoleBadgeInfo } from '../lib/auth';
import {
  uploadPersonelProfilePhotoToStorage,
  deletePersonelProfilePhotoFromStorage,
  getPersonelProfileSafeName,
} from '../lib/supabase';
import { MesajGonderModal } from './MesajGonderModal';

interface UserProfileBannerProps {
  currentUser: string;
  userRole: UserRole;
  darkMode: boolean;
  avatarUrl: string | null;
  avatarFileName?: string | null;
  avatarLoading?: boolean;
  requireProfilePhoto?: boolean;
  onAvatarUpdated: (newUrl: string | null, fileName?: string | null) => void;
  playClickSound?: () => void;
}

function getInitials(name: string): string {
  const parts = (name || 'YK')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'YK';
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('tr-TR');
  return (parts[0][0] + parts[parts.length - 1][0]).toLocaleUpperCase('tr-TR');
}

export function prepareProfilePhotoBlob(
  file: File,
  maxSize = 320
): Promise<{ blob: Blob; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Lütfen geçerli bir resim dosyası (JPG, PNG, WEBP) seçiniz.'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Dosya boyutu 10 MB sınırını aşmamalıdır.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Görsel okunamadı.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Geçersiz görsel dosyası.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        const target = Math.min(maxSize, side);
        canvas.width = target;
        canvas.height = target;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Görsel işlenemedi.'));
          return;
        }
        ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);
        const previewUrl = canvas.toDataURL('image/jpeg', 0.88);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Görsel dosyası hazırlanamadı.'));
              return;
            }
            resolve({ blob, previewUrl });
          },
          'image/jpeg',
          0.88
        );
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const UserProfileBanner: React.FC<UserProfileBannerProps> = ({
  currentUser,
  userRole,
  darkMode,
  avatarUrl,
  avatarFileName = null,
  avatarLoading = false,
  requireProfilePhoto = true,
  onAvatarUpdated,
  playClickSound = () => {},
}) => {
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isMesajModalOpen, setIsMesajModalOpen] = useState(false);
  const [showPhotoRequiredWarning, setShowPhotoRequiredWarning] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [duplicateConflict, setDuplicateConflict] = useState<{
    existingFileName: string;
    existingPublicUrl: string | null;
    newBlob: Blob;
    newPreviewUrl: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const roleInfo = getRoleBadgeInfo(userRole);
  const targetFileName = `${getPersonelProfileSafeName(currentUser)}.jpg`;

  useEffect(() => {
    if (!contextMenu) return;
    const handleClose = () => setContextMenu(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', handleClose);
    window.addEventListener('scroll', handleClose, true);
    window.addEventListener('resize', handleClose);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleClose);
      window.removeEventListener('scroll', handleClose, true);
      window.removeEventListener('resize', handleClose);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [contextMenu]);

  const showStatus = (text: string, isError = false) => {
    setStatusMsg({ text, isError });
    setTimeout(() => {
      setStatusMsg((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const processFile = async (file: File, forceReplace = false) => {
    setIsUploading(true);
    setStatusMsg(null);
    try {
      const { blob, previewUrl } = await prepareProfilePhotoBlob(file, 320);
      const shouldReplace = forceReplace || Boolean(avatarUrl);
      const res = await uploadPersonelProfilePhotoToStorage(currentUser, blob, {
        overwrite: shouldReplace,
        knownFileName: avatarFileName,
      });

      if (res.alreadyExists) {
        setDuplicateConflict({
          existingFileName: res.existingFileName || targetFileName,
          existingPublicUrl: res.existingPublicUrl || avatarUrl,
          newBlob: blob,
          newPreviewUrl: previewUrl,
        });
        showStatus(
          `"${res.existingFileName || targetFileName}" isminde bir profil resmi zaten mevcut!`,
          true
        );
        return;
      }

      if (!res.success || !res.publicUrl) {
        showStatus(res.error || 'Profil resmi kaydedilemedi.', true);
        return;
      }

      onAvatarUpdated(res.publicUrl, res.fileName);
      showStatus(
        shouldReplace
          ? `Eski profil resmi silindi ve güncel resim (${res.fileName}) kaydedildi.`
          : `Profil resmi (${res.fileName}) kaydedildi.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Profil resmi kaydedilemedi.';
      showStatus(msg, true);
    } finally {
      setIsUploading(false);
    }
  };

  const handleConfirmOverwrite = async () => {
    if (!duplicateConflict) return;
    playClickSound();
    setIsUploading(true);
    try {
      const res = await uploadPersonelProfilePhotoToStorage(
        currentUser,
        duplicateConflict.newBlob,
        { overwrite: true, knownFileName: duplicateConflict.existingFileName }
      );
      if (!res.success || !res.publicUrl) {
        showStatus(res.error || 'Profil resmi güncellenemedi.', true);
        return;
      }
      setDuplicateConflict(null);
      onAvatarUpdated(res.publicUrl, res.fileName);
      showStatus(`Eski profil resmi silindi ve güncel resim (${res.fileName}) kaydedildi.`);
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      await processFile(file, Boolean(avatarUrl));
    }
  };

  const handleRemoveAvatar = async () => {
    setContextMenu(null);
    if (!avatarUrl && !avatarFileName) return;
    playClickSound();
    setIsRemoving(true);
    try {
      const res = await deletePersonelProfilePhotoFromStorage(currentUser, avatarFileName);
      if (!res.success) {
        showStatus(res.error || 'Profil resmi silinemedi.', true);
        return;
      }
      onAvatarUpdated(null, null);
      setIsPreviewOpen(false);
      showStatus('Profil resmi DOSYALAR/PERSONEL klasöründen silindi.');
    } finally {
      setIsRemoving(false);
    }
  };

  const handleTriggerUpload = () => {
    setContextMenu(null);
    playClickSound();
    fileInputRef.current?.click();
  };

  const handleAvatarContextMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    playClickSound();
    const menuWidth = 176;
    const menuHeight = 96;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 8);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 8);
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y) });
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      playClickSound();
      await processFile(file);
    }
  };

  const busy = avatarLoading || isUploading || isRemoving;

  return (
    <>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDragging) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative rounded-2xl border backdrop-blur-md px-3.5 py-2.5 sm:px-5 sm:py-3 transition-all ${
          isDragging
            ? 'border-blue-500 bg-white/95 ring-2 ring-blue-400/50 shadow-xl'
            : 'bg-white/80 border-white/70 shadow-lg shadow-slate-900/10'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Profil resmi seç"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
          {/* Profil Fotoğrafı (Tıklanınca veya Sağ Tık: Değiş / Profil Sil) */}
          <div className="relative group shrink-0">
            <button
              type="button"
              disabled={busy}
              onContextMenu={handleAvatarContextMenu}
              onClick={() => {
                setContextMenu(null);
                playClickSound();
                setIsPreviewOpen(true);
              }}
              title="Profil ekranını aç (Değiş / Profil Sil)"
              className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-full overflow-hidden border-2 border-blue-500/60 bg-gradient-to-br from-blue-100 via-indigo-100 to-white text-blue-900 shadow-md transition-all flex items-center justify-center cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-70"
            >
              {busy ? (
                <RefreshCw className="w-5 h-5 animate-spin text-blue-600" />
              ) : avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={`${currentUser} profil resmi`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center">
                  <span className="text-base sm:text-lg font-black tracking-tight leading-none">
                    {getInitials(currentUser)}
                  </span>
                  <User className="w-3 h-3 opacity-60 mt-0.5" />
                </div>
              )}

              {!busy && (
                <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                  <Camera className="w-4 h-4" />
                </span>
              )}
            </button>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm sm:text-base font-black tracking-wide truncate text-slate-900">
                {currentUser}
              </span>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold border bg-blue-600/15 border-blue-600/30 text-blue-900">
                {roleInfo.title}
              </span>
            </div>

            <div className="mt-0.5 flex items-center gap-2 flex-wrap text-[11px] text-slate-700 font-medium">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Aktif Kurumsal Profil</span>
              </span>
              <span className="text-slate-400">•</span>
              <span>
                {avatarLoading
                  ? 'Profil resmi yükleniyor...'
                  : avatarUrl
                  ? `Kayıtlı resim: ${avatarFileName || targetFileName} (Değiş / Profil Sil için resme tıklayın)`
                  : requireProfilePhoto
                  ? 'Profil resmi eklemek için resme tıklayın'
                  : 'Misafir Oturumu'}
              </span>
            </div>

            {statusMsg && (
              <div
                className={`mt-1 inline-flex items-center gap-1 text-[11px] font-bold ${
                  statusMsg.isError ? 'text-amber-800' : 'text-emerald-800'
                }`}
              >
                {statusMsg.isError ? (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{statusMsg.text}</span>
              </div>
            )}
          </div>
          </div>

          {/* Sağ: Mesaj Gönder Butonu */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              disabled={avatarLoading}
              onClick={() => {
                playClickSound();
                if (requireProfilePhoto && !avatarUrl) {
                  setShowPhotoRequiredWarning(true);
                  showStatus('Önce profil resmi yüklemeniz gerekir.', true);
                  return;
                }
                setIsMesajModalOpen(true);
              }}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-black bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg shadow-blue-600/25 border border-blue-400/40 transition-all flex items-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>Mesaj Gönder</span>
            </button>
          </div>
        </div>
      </div>

      {/* PROFİL RESMİ SAĞ TIK MENÜSÜ (DEĞİŞ / KALDIR) */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          className={`fixed z-[70] w-44 rounded-2xl border p-1.5 shadow-2xl backdrop-blur-xl ${
            darkMode
              ? 'bg-[#0e1424]/95 border-white/15 text-white shadow-black/70'
              : 'bg-white border-slate-200 text-slate-900 shadow-slate-900/20'
          }`}
        >
          <button
            type="button"
            disabled={busy}
            onClick={handleTriggerUpload}
            className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50 ${
              darkMode
                ? 'hover:bg-blue-500/20 text-blue-200'
                : 'hover:bg-blue-50 text-blue-700'
            }`}
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Değiş</span>
          </button>

          <button
            type="button"
            disabled={busy || !avatarUrl}
            onClick={handleRemoveAvatar}
            className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              darkMode
                ? 'hover:bg-rose-500/20 text-rose-300'
                : 'hover:bg-rose-50 text-rose-700'
            }`}
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>Profil Sil</span>
          </button>
        </div>
      )}

      {/* AYNI İSİMDE PROFİL RESMİ VAR UYARI MODALI */}
      {duplicateConflict && (
        <div
          onClick={() => !isUploading && setDuplicateConflict(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative max-w-md w-full rounded-3xl border p-6 space-y-4 shadow-2xl ${
              darkMode
                ? 'bg-[#0b1120] border-amber-500/40 text-white'
                : 'bg-white border-amber-400 text-slate-900'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-black">Aynı İsimde Profil Resmi Zaten Var</h3>
                <p
                  className={`text-xs mt-1 leading-relaxed ${
                    darkMode ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  <strong>DOSYALAR / PERSONEL</strong> klasöründe{' '}
                  <strong className="font-mono">{duplicateConflict.existingFileName}</strong>{' '}
                  isminde bir profil resmi zaten kayıtlı. Yeni seçtiğiniz resmi mevcut resmin
                  üzerine yazmak ister misiniz?
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div
                className={`p-3 rounded-2xl border text-center space-y-2 ${
                  darkMode ? 'bg-white/[0.03] border-white/10' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="text-[11px] font-bold text-slate-400 uppercase">Mevcut Resim</div>
                <div className="w-20 h-20 mx-auto rounded-full overflow-hidden border-2 border-slate-500/40">
                  {duplicateConflict.existingPublicUrl ? (
                    <img
                      src={duplicateConflict.existingPublicUrl}
                      alt="Mevcut profil resmi"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-slate-800 text-slate-400">
                      <User className="w-8 h-8" />
                    </div>
                  )}
                </div>
              </div>

              <div
                className={`p-3 rounded-2xl border text-center space-y-2 ${
                  darkMode
                    ? 'bg-blue-500/10 border-blue-500/30'
                    : 'bg-blue-50 border-blue-200'
                }`}
              >
                <div className="text-[11px] font-bold text-blue-400 uppercase">Yeni Seçilen</div>
                <div className="w-20 h-20 mx-auto rounded-full overflow-hidden border-2 border-blue-500">
                  <img
                    src={duplicateConflict.newPreviewUrl}
                    alt="Yeni profil resmi"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isUploading}
                onClick={() => {
                  playClickSound();
                  setDuplicateConflict(null);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  darkMode
                    ? 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                }`}
              >
                İptal
              </button>
              <button
                type="button"
                disabled={isUploading}
                onClick={handleConfirmOverwrite}
                className="px-4 py-2 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
              >
                {isUploading ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{isUploading ? 'Kaydediliyor...' : 'Üzerine Yaz ve Kaydet'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Profil Üzerine Tıklanınca Açılan Ekran (Değiş / Kaldır) */}
      {isPreviewOpen && (
        <div
          onClick={() => !busy && setIsPreviewOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative max-w-sm w-full rounded-3xl border p-6 text-center space-y-4 shadow-2xl ${
              darkMode
                ? 'bg-[#0b1120] border-white/15 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => setIsPreviewOpen(false)}
              className={`absolute top-3.5 right-3.5 p-1.5 rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
                darkMode
                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title="Kapat"
            >
              <X className="w-4 h-4" />
            </button>

            <div
              className={`w-48 h-48 mx-auto rounded-full overflow-hidden border-4 shadow-xl flex items-center justify-center ${
                darkMode
                  ? 'border-blue-500/40 bg-gradient-to-br from-blue-600/25 via-indigo-600/25 to-slate-800 text-white'
                  : 'border-blue-500/40 bg-gradient-to-br from-blue-100 via-indigo-100 to-slate-100 text-blue-900'
              }`}
            >
              {busy ? (
                <RefreshCw className="w-9 h-9 animate-spin text-blue-400" />
              ) : avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={`${currentUser} profil resmi`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-1">
                  <span className="text-4xl font-black tracking-tight leading-none">
                    {getInitials(currentUser)}
                  </span>
                  <span className="text-xs opacity-60">Profil Resmi Yok</span>
                </div>
              )}
            </div>

            <div>
              <h3 className="text-base font-black">{currentUser}</h3>
              <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                {roleInfo.title}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setIsPreviewOpen(false);
                  handleTriggerUpload();
                }}
                className="px-4 py-2.5 rounded-xl text-xs font-black bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white flex items-center justify-center gap-1.5 shadow-md cursor-pointer active:scale-95 disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                <span>Değiş</span>
              </button>

              <button
                type="button"
                disabled={busy || !avatarUrl}
                onClick={handleRemoveAvatar}
                className={`px-4 py-2.5 rounded-xl text-xs font-black border flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${
                  darkMode
                    ? 'bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 border-rose-500/35'
                    : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                <span>{isRemoving ? 'Siliniyor...' : 'Profil Sil'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* PROFİL RESMİ BOŞSA MESAJ GÖNDER UYARI MODALI */}
      {showPhotoRequiredWarning && (
        <div
          onClick={() => setShowPhotoRequiredWarning(false)}
          className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative max-w-md w-full rounded-3xl border p-6 text-center space-y-4 shadow-2xl ${
              darkMode
                ? 'bg-[#0b1120] border-amber-500/45 text-white'
                : 'bg-white border-amber-400 text-slate-900'
            }`}
          >
            <button
              type="button"
              onClick={() => setShowPhotoRequiredWarning(false)}
              className={`absolute top-3.5 right-3.5 p-1.5 rounded-xl transition-colors cursor-pointer ${
                darkMode
                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title="Kapat"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-16 h-16 mx-auto rounded-full bg-amber-500/20 border-2 border-amber-400/50 flex items-center justify-center text-amber-400">
              <AlertTriangle className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-black">Önce Profil Resmi Yüklemeniz Gerekir</h3>
              <p
                className={`text-xs sm:text-sm leading-relaxed ${
                  darkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                Mesaj gönderebilmek için önce profil resminizi yüklemeniz gerekmektedir.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowPhotoRequiredWarning(false);
                  handleTriggerUpload();
                }}
                className="px-4 py-2.5 rounded-xl text-xs font-black bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white flex items-center justify-center gap-1.5 shadow-md cursor-pointer active:scale-95"
              >
                <Upload className="w-4 h-4" />
                <span>Profil Resmi Yükle</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setShowPhotoRequiredWarning(false);
                }}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold border cursor-pointer active:scale-95 ${
                  darkMode
                    ? 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                }`}
              >
                Tamam
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mesaj Gönder Modalı (DOSYALAR/PERSONEL Resimleri Listesi) */}
      <MesajGonderModal
        isOpen={isMesajModalOpen}
        onClose={() => setIsMesajModalOpen(false)}
        darkMode={darkMode}
        playClickSound={playClickSound}
      />
    </>
  );
};

export default UserProfileBanner;
