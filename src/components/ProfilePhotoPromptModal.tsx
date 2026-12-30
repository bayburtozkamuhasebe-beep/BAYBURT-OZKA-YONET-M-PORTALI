import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Camera,
  Clock,
  Upload,
  AlertCircle,
  AlertTriangle,
  UserCircle2,
  X,
  RefreshCw,
} from 'lucide-react';
import { prepareProfilePhotoBlob } from './UserProfileBanner';
import { uploadPersonelProfilePhotoToStorage } from '../lib/supabase';

interface ProfilePhotoPromptModalProps {
  isOpen: boolean;
  currentUser: string;
  darkMode: boolean;
  onLater: () => void;
  onUploaded: (publicUrl: string, fileName?: string | null) => void;
  playClickSound?: () => void;
}

export const ProfilePhotoPromptModal: React.FC<ProfilePhotoPromptModalProps> = ({
  isOpen,
  currentUser,
  darkMode,
  onLater,
  onUploaded,
  playClickSound = () => {},
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [duplicatePending, setDuplicatePending] = useState<{
    existingFileName: string;
    blob: Blob;
  } | null>(null);

  if (!isOpen) return null;

  const handleChooseFile = () => {
    playClickSound();
    setErrorMsg(null);
    setDuplicatePending(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsSaving(true);
    setErrorMsg(null);
    setDuplicatePending(null);
    try {
      const { blob } = await prepareProfilePhotoBlob(file, 320);
      const res = await uploadPersonelProfilePhotoToStorage(currentUser, blob, {
        overwrite: false,
      });

      if (res.alreadyExists) {
        setDuplicatePending({
          existingFileName: res.existingFileName || currentUser,
          blob,
        });
        return;
      }

      if (res.success && res.publicUrl) {
        onUploaded(res.publicUrl, res.fileName);
      } else {
        setErrorMsg(res.error || 'Profil resmi kaydedilemedi.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Profil resmi kaydedilemedi.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOverwriteConfirm = async () => {
    if (!duplicatePending) return;
    playClickSound();
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await uploadPersonelProfilePhotoToStorage(
        currentUser,
        duplicatePending.blob,
        { overwrite: true }
      );
      if (res.success && res.publicUrl) {
        setDuplicatePending(null);
        onUploaded(res.publicUrl, res.fileName);
      } else {
        setErrorMsg(res.error || 'Profil resmi üzerine yazılamadı.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[55] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => {
            if (isSaving) return;
            playClickSound();
            onLater();
          }}
          className="fixed inset-0 bg-black/75 backdrop-blur-md"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 14 }}
          transition={{ type: 'spring', duration: 0.32, bounce: 0.2 }}
          className={`relative z-10 w-full max-w-md rounded-3xl border p-6 sm:p-7 shadow-2xl overflow-hidden ${
            darkMode
              ? 'bg-[#0c111d] border-amber-500/35 text-white shadow-black/70'
              : 'bg-white border-amber-300 text-slate-900 shadow-slate-900/20'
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

          <button
            type="button"
            disabled={isSaving}
            onClick={() => {
              playClickSound();
              onLater();
            }}
            title="Daha Sonra"
            className={`absolute top-4 right-4 p-2 rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
              darkMode
                ? 'text-slate-400 hover:text-white hover:bg-white/10'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <X className="w-4 h-4" />
          </button>

          <div className="text-center space-y-3.5">
            <div className="relative w-20 h-20 mx-auto">
              <div
                className={`w-20 h-20 rounded-full flex items-center justify-center border-2 ${
                  darkMode
                    ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                    : 'bg-amber-50 border-amber-400 text-amber-600'
                }`}
              >
                <UserCircle2 className="w-11 h-11" />
              </div>
              <span className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-blue-600 text-white border-2 border-[#0c111d] flex items-center justify-center shadow-md">
                <Camera className="w-3.5 h-3.5" />
              </span>
            </div>

            <div className="space-y-1.5">
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                  darkMode
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                    : 'bg-amber-50 text-amber-800 border-amber-300'
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Profil Uyarısı</span>
              </div>

              <h2 className="text-xl font-black tracking-tight">
                Profil Resmi Ekleyiniz
              </h2>

              <p
                className={`text-xs sm:text-sm leading-relaxed ${
                  darkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                Sayın <strong className={darkMode ? 'text-white' : 'text-slate-900'}>{currentUser}</strong>, profil resminiz henüz eklenmemiştir. Şimdi profil resmi eklemek ister misiniz?
              </p>
            </div>

            {duplicatePending && (
              <div
                className={`p-3 rounded-2xl border text-left space-y-2.5 ${
                  darkMode
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                <div className="flex items-start gap-2 text-xs font-semibold">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>{duplicatePending.existingFileName}</strong> isminde bir profil resmi
                    zaten mevcut. Üzerine yazmak ister misiniz?
                  </span>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setDuplicatePending(null)}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/20"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleOverwriteConfirm}
                    className="px-3 py-1.5 rounded-lg text-xs font-black bg-amber-500 hover:bg-amber-400 text-slate-950"
                  >
                    {isSaving ? 'Kaydediliyor...' : 'Üzerine Yaz'}
                  </button>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-400 font-semibold flex items-center justify-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={handleChooseFile}
                className="px-4 py-3 rounded-xl text-sm font-black bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg shadow-blue-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
              >
                {isSaving ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>{isSaving ? 'Ekleniyor...' : 'Ekle'}</span>
              </button>

              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  playClickSound();
                  onLater();
                }}
                className={`px-4 py-3 rounded-xl text-sm font-bold border transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 ${
                  darkMode
                    ? 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>Daha Sonra</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default ProfilePhotoPromptModal;
