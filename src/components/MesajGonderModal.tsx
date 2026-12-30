import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Send, Search, RefreshCw, Users, AlertCircle } from 'lucide-react';
import {
  fetchAllPersonelProfilePhotosFromStorage,
  PersonelProfilePhotoItem,
} from '../lib/supabase';

interface MesajGonderModalProps {
  isOpen: boolean;
  onClose: () => void;
  darkMode: boolean;
  playClickSound?: () => void;
}

export const MesajGonderModal: React.FC<MesajGonderModalProps> = ({
  isOpen,
  onClose,
  darkMode,
  playClickSound = () => {},
}) => {
  const [photos, setPhotos] = useState<PersonelProfilePhotoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const loadPhotos = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAllPersonelProfilePhotosFromStorage();
      if (res.error) {
        setErrorMsg(res.error);
      }
      setPhotos(res.data || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Resimler yüklenemedi.');
      setPhotos([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      loadPhotos();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return photos;
    return photos.filter((p) => p.displayName.toLowerCase().includes(q));
  }, [photos, searchQuery]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        onClick={onClose}
        className="fixed inset-0 z-[65] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => e.stopPropagation()}
          className={`relative w-full max-w-4xl max-h-[88vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden ${
            darkMode
              ? 'bg-[#0b1120] border-white/15 text-white'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          {/* Başlık */}
          <div
            className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
              darkMode
                ? 'border-white/10 bg-gradient-to-r from-blue-950/60 via-slate-900 to-indigo-950/50'
                : 'border-slate-200 bg-gradient-to-r from-blue-50 via-white to-indigo-50'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md shrink-0">
                <Send className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-black tracking-wide">
                    MESAJ GÖNDER
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                      darkMode
                        ? 'bg-blue-500/20 text-blue-300 border-blue-500/35'
                        : 'bg-blue-100 text-blue-800 border-blue-200'
                    }`}
                  >
                    {photos.length} Kişi
                  </span>
                </div>
                <p className={`text-xs truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  Kayıtlı kullanıcı profilleri
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  playClickSound();
                  loadPhotos();
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  darkMode
                    ? 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-200'
                    : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                }`}
                title="Listeyi yenile"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Yenile</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  onClose();
                }}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  darkMode
                    ? 'text-slate-400 hover:text-white hover:bg-white/10'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
                title="Kapat"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Arama Çubuğu */}
          <div
            className={`px-5 py-3 border-b ${
              darkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-100 bg-slate-50/70'
            }`}
          >
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="İsim ile ara..."
                className={`w-full pl-10 pr-8 py-2 rounded-xl border text-xs sm:text-sm focus:outline-none focus:border-blue-500 ${
                  darkMode
                    ? 'bg-black/40 border-white/15 text-white placeholder-slate-500'
                    : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* İçerik: Profil Resimleri ve İsimleri (Uzantısız) */}
          <div className="p-5 overflow-y-auto flex-1">
            {loading ? (
              <div className="py-16 text-center space-y-3">
                <RefreshCw className="w-8 h-8 text-blue-500 animate-spin mx-auto" />
                <p className={`text-sm font-medium ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                  Profil resimleri yükleniyor...
                </p>
              </div>
            ) : errorMsg ? (
              <div className="py-12 text-center space-y-3">
                <AlertCircle className="w-9 h-9 text-rose-400 mx-auto" />
                <p className="text-sm font-semibold text-rose-400">{errorMsg}</p>
                <button
                  type="button"
                  onClick={loadPhotos}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                >
                  Tekrar Dene
                </button>
              </div>
            ) : filteredPhotos.length === 0 ? (
              <div className="py-16 text-center space-y-2">
                <Users className="w-10 h-10 text-slate-500 mx-auto opacity-60" />
                <p className={`text-sm font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  {searchQuery
                    ? 'Aramaya uygun kullanıcı bulunamadı.'
                    : 'Henüz kayıtlı profil resmi bulunmuyor.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {filteredPhotos.map((person) => (
                  <div
                    key={person.fileName}
                    className={`group rounded-2xl border p-4 flex flex-col items-center text-center gap-3 transition-all hover:scale-[1.02] ${
                      darkMode
                        ? 'bg-white/[0.03] hover:bg-blue-500/10 border-white/10 hover:border-blue-400/50 shadow-lg shadow-black/20'
                        : 'bg-slate-50/80 hover:bg-blue-50/70 border-slate-200 hover:border-blue-400 shadow-xs'
                    }`}
                  >
                    <div
                      className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden border-2 shadow-md transition-transform group-hover:scale-105 ${
                        darkMode ? 'border-blue-400/50 bg-slate-800' : 'border-blue-500/40 bg-white'
                      }`}
                    >
                      <img
                        src={person.publicUrl}
                        alt={person.displayName}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div
                      className={`text-xs sm:text-sm font-black uppercase tracking-wide leading-snug break-words w-full ${
                        darkMode
                          ? 'text-white group-hover:text-blue-300'
                          : 'text-slate-900 group-hover:text-blue-700'
                      }`}
                    >
                      {person.displayName}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default MesajGonderModal;
