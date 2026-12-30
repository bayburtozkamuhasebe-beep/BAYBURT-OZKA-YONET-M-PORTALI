import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  RefreshCw,
  Search,
  Building2,
  Wallet,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  Download,
  Printer,
  Eye,
  Users,
  TrendingUp,
  TrendingDown,
  ArrowUpDown,
  AlertCircle,
  CheckCircle2,
  Calendar,
  UserCheck,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { OzkaLogo } from './OzkaLogo';
import {
  fetchPersonelAvansBakiyeFromSupabase,
  fetchPersonelAvansOdenenFromSupabase,
  fetchPersonelAvansKesilenFromSupabase,
  insertPersonelAvansOdenenToSupabase,
  insertPersonelAvansKesilenToSupabase,
  updatePersonelAvansOdenenInSupabase,
  deletePersonelAvansOdenenFromSupabase,
  updatePersonelAvansKesilenInSupabase,
  deletePersonelAvansKesilenFromSupabase,
  updatePersonelAvansPersonelInfoInSupabase,
  fetchSantiyeIsimleriFromSupabase,
  fetchPersonelGorevler,
  extractSantiyeName,
  PersonelAvansBakiyeRow,
  PersonelAvansOdenenRow,
  PersonelAvansKesilenRow,
  PersonelGorevRow,
} from '../lib/supabase';

interface PersonelAvansBakiyeScreenProps {
  onBack: () => void;
  playClickSound?: () => void;
}

type ActiveTab = 'bakiye' | 'odenenler' | 'kesilenler';
type BakiyeSortField = 'adisoyadi' | 'santiyesi' | 'toplam_odenen' | 'toplam_kesilen' | 'kalan_avans_bakiyesi';

const formatTRY = (val?: number | null): string => {
  const num = Number(val);
  if (val === undefined || val === null || Number.isNaN(num)) return '0,00 ₺';
  return (
    new Intl.NumberFormat('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num) + ' ₺'
  );
};

const formatDateTR = (dateStr?: string | null): string => {
  if (!dateStr) return '-';
  try {
    const clean = dateStr.split('T')[0];
    const parts = clean.split('-');
    if (parts.length === 3) return `${parts[2]}.${parts[1]}.${parts[0]}`;
    return dateStr;
  } catch {
    return dateStr;
  }
};

const parseAmountInput = (raw: string): number => {
  const trimmed = raw.trim();
  if (!trimmed) return NaN;
  if (trimmed.includes(',') && trimmed.includes('.')) {
    return parseFloat(trimmed.replace(/\./g, '').replace(',', '.'));
  }
  if (trimmed.includes(',')) {
    return parseFloat(trimmed.replace(',', '.'));
  }
  return parseFloat(trimmed);
};

export const PersonelAvansBakiyeScreen: React.FC<PersonelAvansBakiyeScreenProps> = ({
  onBack,
  playClickSound = () => {},
}) => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('bakiye');

  // Veri Listeleri
  const [bakiyeList, setBakiyeList] = useState<PersonelAvansBakiyeRow[]>([]);
  const [odenenList, setOdenenList] = useState<PersonelAvansOdenenRow[]>([]);
  const [kesilenList, setKesilenList] = useState<PersonelAvansKesilenRow[]>([]);
  const [gorevPersoneller, setGorevPersoneller] = useState<PersonelGorevRow[]>([]);
  const [santiyeListesi, setSantiyeListesi] = useState<string[]>([]);

  // Yükleme & Bildirim Durumları
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Filtreler & Sıralama
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSantiye, setSelectedSantiye] = useState('TÜMÜ');
  const [bakiyeDurumFilter, setBakiyeDurumFilter] = useState<'all' | 'positive' | 'settled'>('all');
  const [sortField, setSortField] = useState<BakiyeSortField>('kalan_avans_bakiyesi');
  const [sortAsc, setSortAsc] = useState(false);

  // İşlem Modalı (Ödenen / Kesilen Ekle veya Güncelle)
  const [txModalMode, setTxModalMode] = useState<'add-odenen' | 'edit-odenen' | 'add-kesilen' | 'edit-kesilen' | null>(null);
  const [editingTxId, setEditingTxId] = useState<number | string | null>(null);
  const [formTcno, setFormTcno] = useState('');
  const [formAdSoyad, setFormAdSoyad] = useState('');
  const [formSantiye, setFormSantiye] = useState('');
  const [formTutar, setFormTutar] = useState('');
  const [formTarih, setFormTarih] = useState(() => new Date().toISOString().slice(0, 10));
  const [formBordroDonemi, setFormBordroDonemi] = useState(() => new Date().toISOString().slice(0, 7));
  const [formAciklama, setFormAciklama] = useState('');
  const [isSavingTx, setIsSavingTx] = useState(false);
  const [personelPickerSearch, setPersonelPickerSearch] = useState('');

  // Inline Silme Onayı
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'odenen' | 'kesilen';
    id: number | string;
    label: string;
    amount: number;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Personel Detay Ekstresi Modalı
  const [detailPersonel, setDetailPersonel] = useState<PersonelAvansBakiyeRow | null>(null);
  const [editingPersonelInfo, setEditingPersonelInfo] = useState(false);
  const [editInfoTc, setEditInfoTc] = useState('');
  const [editInfoAd, setEditInfoAd] = useState('');
  const [editInfoSantiye, setEditInfoSantiye] = useState('');
  const [isSavingPersonelInfo, setIsSavingPersonelInfo] = useState(false);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  };

  const loadAllData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);

    try {
      const [bakiyeRes, odenenRes, kesilenRes] = await Promise.all([
        fetchPersonelAvansBakiyeFromSupabase(),
        fetchPersonelAvansOdenenFromSupabase(),
        fetchPersonelAvansKesilenFromSupabase(),
      ]);

      setBakiyeList(bakiyeRes.data || []);
      setOdenenList(odenenRes.data || []);
      setKesilenList(kesilenRes.data || []);

      if (bakiyeRes.error && odenenRes.error && kesilenRes.error) {
        setLoadError(bakiyeRes.error || odenenRes.error || 'Avans verileri yüklenemedi.');
      }

      const sitesSet = new Set<string>();
      (bakiyeRes.data || []).forEach((r) => r.santiyesi && sitesSet.add(r.santiyesi.trim()));
      (odenenRes.data || []).forEach((r) => r.santiyesi && sitesSet.add(r.santiyesi.trim()));
      (kesilenRes.data || []).forEach((r) => r.santiyesi && sitesSet.add(r.santiyesi.trim()));

      try {
        const [rawSites, gorevler] = await Promise.all([
          fetchSantiyeIsimleriFromSupabase(),
          fetchPersonelGorevler(),
        ]);
        rawSites.forEach((s) => {
          const clean = extractSantiyeName(s);
          if (clean) sitesSet.add(clean);
        });
        gorevler.forEach((g) => {
          const site = (g.santiyesi || g.santiye || '').trim();
          if (site) sitesSet.add(site);
        });
        setGorevPersoneller(gorevler || []);
      } catch {
        // ignore autocomplete fetch errors
      }

      setSantiyeListesi(Array.from(sitesSet).filter(Boolean).sort((a, b) => a.localeCompare(b, 'tr')));

      if (isManual) {
        showToast('Personel avans ve bakiye verileri güncellendi.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Veriler yüklenirken hata oluştu.';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAllData(false);
  }, []);

  // Personel öneri havuzu (mevcut avans kayıtları + personelgorev)
  const knownPersoneller = useMemo(() => {
    const map = new Map<string, { tcno: string; adisoyadi: string; santiyesi: string }>();
    gorevPersoneller.forEach((g) => {
      const tc = (g.tcno || '').trim();
      const ad = (g.personel_adi || '').trim();
      const santiye = (g.santiyesi || g.santiye || '').trim();
      if (tc || ad) {
        map.set(tc || ad, { tcno: tc, adisoyadi: ad, santiyesi: santiye });
      }
    });
    bakiyeList.forEach((b) => {
      const tc = (b.tcno || '').trim();
      const ad = (b.adisoyadi || '').trim();
      const santiye = (b.santiyesi || '').trim();
      if (tc || ad) {
        map.set(tc || ad, { tcno: tc, adisoyadi: ad, santiyesi: santiye });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.adisoyadi.localeCompare(b.adisoyadi, 'tr'));
  }, [gorevPersoneller, bakiyeList]);

  const filteredPersonelSuggestions = useMemo(() => {
    const q = personelPickerSearch.trim().toLowerCase();
    if (!q) return knownPersoneller.slice(0, 8);
    return knownPersoneller
      .filter(
        (p) =>
          p.adisoyadi.toLowerCase().includes(q) ||
          p.tcno.toLowerCase().includes(q) ||
          p.santiyesi.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [knownPersoneller, personelPickerSearch]);

  // Genel KPI İstatistikleri
  const stats = useMemo(() => {
    const toplamOdenen = bakiyeList.reduce((acc, r) => acc + (Number(r.toplam_odenen) || 0), 0);
    const toplamKesilen = bakiyeList.reduce((acc, r) => acc + (Number(r.toplam_kesilen) || 0), 0);
    const netKalan = bakiyeList.reduce((acc, r) => acc + (Number(r.kalan_avans_bakiyesi) || 0), 0);
    const bakiyeOlanCount = bakiyeList.filter((r) => (Number(r.kalan_avans_bakiyesi) || 0) > 0).length;
    return {
      toplamOdenen,
      toplamKesilen,
      netKalan,
      personelSayisi: bakiyeList.length,
      bakiyeOlanCount,
      odenenAdet: odenenList.length,
      kesilenAdet: kesilenList.length,
    };
  }, [bakiyeList, odenenList, kesilenList]);

  // Filtrelenmiş Bakiye Listesi
  const filteredBakiye = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = bakiyeList.filter((row) => {
      if (selectedSantiye !== 'TÜMÜ' && (row.santiyesi || '').trim() !== selectedSantiye) {
        return false;
      }
      const kalan = Number(row.kalan_avans_bakiyesi) || 0;
      if (bakiyeDurumFilter === 'positive' && kalan <= 0) return false;
      if (bakiyeDurumFilter === 'settled' && kalan > 0) return false;
      if (q) {
        const match =
          (row.tcno || '').toLowerCase().includes(q) ||
          (row.adisoyadi || '').toLowerCase().includes(q) ||
          (row.santiyesi || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'adisoyadi' || sortField === 'santiyesi') {
        cmp = (a[sortField] || '').localeCompare(b[sortField] || '', 'tr');
      } else {
        cmp = (Number(a[sortField]) || 0) - (Number(b[sortField]) || 0);
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [bakiyeList, searchQuery, selectedSantiye, bakiyeDurumFilter, sortField, sortAsc]);

  // Filtrelenmiş Ödenen Listesi
  const filteredOdenen = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return odenenList.filter((row) => {
      if (selectedSantiye !== 'TÜMÜ' && (row.santiyesi || '').trim() !== selectedSantiye) {
        return false;
      }
      if (q) {
        const match =
          (row.tcno || '').toLowerCase().includes(q) ||
          (row.adisoyadi || '').toLowerCase().includes(q) ||
          (row.santiyesi || '').toLowerCase().includes(q) ||
          (row.aciklama || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [odenenList, searchQuery, selectedSantiye]);

  // Filtrelenmiş Kesilen Listesi
  const filteredKesilen = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return kesilenList.filter((row) => {
      if (selectedSantiye !== 'TÜMÜ' && (row.santiyesi || '').trim() !== selectedSantiye) {
        return false;
      }
      if (q) {
        const match =
          (row.tcno || '').toLowerCase().includes(q) ||
          (row.adisoyadi || '').toLowerCase().includes(q) ||
          (row.santiyesi || '').toLowerCase().includes(q) ||
          (row.bordro_donemi || '').toLowerCase().includes(q) ||
          (row.aciklama || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [kesilenList, searchQuery, selectedSantiye]);

  // Filtrelenmiş Toplamlar
  const filteredBakiyeSums = useMemo(
    () =>
      filteredBakiye.reduce(
        (acc, r) => ({
          odenen: acc.odenen + (Number(r.toplam_odenen) || 0),
          kesilen: acc.kesilen + (Number(r.toplam_kesilen) || 0),
          kalan: acc.kalan + (Number(r.kalan_avans_bakiyesi) || 0),
        }),
        { odenen: 0, kesilen: 0, kalan: 0 }
      ),
    [filteredBakiye]
  );

  const filteredOdenenSum = useMemo(
    () => filteredOdenen.reduce((acc, r) => acc + (Number(r.odenen) || 0), 0),
    [filteredOdenen]
  );

  const filteredKesilenSum = useMemo(
    () => filteredKesilen.reduce((acc, r) => acc + (Number(r.kesilen) || 0), 0),
    [filteredKesilen]
  );

  // Sıralama değiştir
  const toggleSort = (field: BakiyeSortField) => {
    playClickSound();
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'adisoyadi' || field === 'santiyesi');
    }
  };

  // Modal Açma Yardımcıları
  const openAddOdenenModal = (prefill?: { tcno?: string; adisoyadi?: string; santiyesi?: string }) => {
    playClickSound();
    setTxModalMode('add-odenen');
    setEditingTxId(null);
    setFormTcno(prefill?.tcno || '');
    setFormAdSoyad(prefill?.adisoyadi || '');
    setFormSantiye(prefill?.santiyesi || '');
    setFormTutar('');
    setFormTarih(new Date().toISOString().slice(0, 10));
    setFormAciklama('');
    setPersonelPickerSearch('');
  };

  const openEditOdenenModal = (row: PersonelAvansOdenenRow) => {
    playClickSound();
    setTxModalMode('edit-odenen');
    setEditingTxId(row.id ?? null);
    setFormTcno(row.tcno || '');
    setFormAdSoyad(row.adisoyadi || '');
    setFormSantiye(row.santiyesi || '');
    setFormTutar(String(row.odenen ?? ''));
    setFormTarih((row.tarih || new Date().toISOString()).slice(0, 10));
    setFormAciklama(row.aciklama || '');
    setPersonelPickerSearch('');
  };

  const openAddKesilenModal = (prefill?: { tcno?: string; adisoyadi?: string; santiyesi?: string; tutar?: number }) => {
    playClickSound();
    setTxModalMode('add-kesilen');
    setEditingTxId(null);
    setFormTcno(prefill?.tcno || '');
    setFormAdSoyad(prefill?.adisoyadi || '');
    setFormSantiye(prefill?.santiyesi || '');
    setFormTutar(prefill?.tutar && prefill.tutar > 0 ? String(prefill.tutar) : '');
    setFormTarih(new Date().toISOString().slice(0, 10));
    setFormBordroDonemi(new Date().toISOString().slice(0, 7));
    setFormAciklama('');
    setPersonelPickerSearch('');
  };

  const openEditKesilenModal = (row: PersonelAvansKesilenRow) => {
    playClickSound();
    setTxModalMode('edit-kesilen');
    setEditingTxId(row.id ?? null);
    setFormTcno(row.tcno || '');
    setFormAdSoyad(row.adisoyadi || '');
    setFormSantiye(row.santiyesi || '');
    setFormTutar(String(row.kesilen ?? ''));
    setFormTarih((row.tarih || new Date().toISOString()).slice(0, 10));
    setFormBordroDonemi(row.bordro_donemi || '');
    setFormAciklama(row.aciklama || '');
    setPersonelPickerSearch('');
  };

  const handleTcInputChange = (val: string) => {
    const clean = val.replace(/\D/g, '').slice(0, 11);
    setFormTcno(clean);
    if (clean.length === 11) {
      const match = knownPersoneller.find((p) => p.tcno.trim() === clean);
      if (match) {
        if (!formAdSoyad.trim()) setFormAdSoyad(match.adisoyadi);
        if (!formSantiye.trim()) setFormSantiye(match.santiyesi);
      }
    }
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const tc = formTcno.trim();
    const ad = formAdSoyad.trim().toLocaleUpperCase('tr-TR');
    const santiye = formSantiye.trim().toLocaleUpperCase('tr-TR');
    const amount = parseAmountInput(formTutar);

    if (!tc || tc.length !== 11) {
      showToast('Lütfen 11 haneli geçerli bir TC Kimlik No giriniz.', 'error');
      return;
    }
    if (!ad) {
      showToast('Lütfen personel adı soyadını giriniz.', 'error');
      return;
    }
    if (!santiye) {
      showToast('Lütfen şantiye bilgisini giriniz.', 'error');
      return;
    }
    if (Number.isNaN(amount) || amount <= 0) {
      showToast('Lütfen 0’dan büyük geçerli bir tutar giriniz.', 'error');
      return;
    }

    setIsSavingTx(true);
    playClickSound();

    try {
      if (txModalMode === 'add-odenen') {
        const res = await insertPersonelAvansOdenenToSupabase({
          tcno: tc,
          adisoyadi: ad,
          santiyesi: santiye,
          odenen: amount,
          tarih: formTarih,
          aciklama: formAciklama.trim() || undefined,
        });
        if (!res.success) {
          showToast(`Ödenen avans kaydedilemedi: ${res.error || 'Bilinmeyen hata'}`, 'error');
          return;
        }
        showToast(`${ad} için ${formatTRY(amount)} ödenen avans kaydedildi.`);
      } else if (txModalMode === 'edit-odenen' && editingTxId !== null) {
        const res = await updatePersonelAvansOdenenInSupabase(editingTxId, {
          tcno: tc,
          adisoyadi: ad,
          santiyesi: santiye,
          odenen: amount,
          tarih: formTarih,
          aciklama: formAciklama.trim() || '',
        });
        if (!res.success) {
          showToast(`Kayıt güncellenemedi: ${res.error || 'Bilinmeyen hata'}`, 'error');
          return;
        }
        showToast('Ödenen avans kaydı güncellendi.');
      } else if (txModalMode === 'add-kesilen') {
        const res = await insertPersonelAvansKesilenToSupabase({
          tcno: tc,
          adisoyadi: ad,
          santiyesi: santiye,
          kesilen: amount,
          tarih: formTarih,
          bordro_donemi: formBordroDonemi.trim() || undefined,
          aciklama: formAciklama.trim() || undefined,
        });
        if (!res.success) {
          showToast(`Kesinti kaydedilemedi: ${res.error || 'Bilinmeyen hata'}`, 'error');
          return;
        }
        showToast(`${ad} için ${formatTRY(amount)} avans kesintisi kaydedildi.`);
      } else if (txModalMode === 'edit-kesilen' && editingTxId !== null) {
        const res = await updatePersonelAvansKesilenInSupabase(editingTxId, {
          tcno: tc,
          adisoyadi: ad,
          santiyesi: santiye,
          kesilen: amount,
          tarih: formTarih,
          bordro_donemi: formBordroDonemi.trim() || '',
          aciklama: formAciklama.trim() || '',
        });
        if (!res.success) {
          showToast(`Kesinti güncellenemedi: ${res.error || 'Bilinmeyen hata'}`, 'error');
          return;
        }
        showToast('Kesilen avans kaydı güncellendi.');
      }

      setTxModalMode(null);
      setEditingTxId(null);
      await loadAllData(false);
    } finally {
      setIsSavingTx(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    playClickSound();

    try {
      const res =
        deleteTarget.type === 'odenen'
          ? await deletePersonelAvansOdenenFromSupabase(deleteTarget.id)
          : await deletePersonelAvansKesilenFromSupabase(deleteTarget.id);

      if (!res.success) {
        showToast(`Silme işlemi başarısız: ${res.error || 'Bilinmeyen hata'}`, 'error');
        return;
      }
      showToast('Avans kaydı başarıyla silindi.');
      setDeleteTarget(null);
      await loadAllData(false);
    } finally {
      setIsDeleting(false);
    }
  };

  // Personel Detay Ekstresi Verileri
  const detailTransactions = useMemo(() => {
    if (!detailPersonel) return { odenenler: [], kesilenler: [], merged: [] };
    const tc = (detailPersonel.tcno || '').trim();
    const odenenler = odenenList.filter((o) => (o.tcno || '').trim() === tc);
    const kesilenler = kesilenList.filter((k) => (k.tcno || '').trim() === tc);

    const merged = [
      ...odenenler.map((o) => ({
        kind: 'odenen' as const,
        id: o.id,
        tarih: o.tarih || o.created_at?.slice(0, 10) || '',
        tutar: Number(o.odenen) || 0,
        bordro_donemi: '-',
        aciklama: o.aciklama || 'Ödenen Avans',
        raw: o,
      })),
      ...kesilenler.map((k) => ({
        kind: 'kesilen' as const,
        id: k.id,
        tarih: k.tarih || k.created_at?.slice(0, 10) || '',
        tutar: Number(k.kesilen) || 0,
        bordro_donemi: k.bordro_donemi || '-',
        aciklama: k.aciklama || 'Avans Kesintisi',
        raw: k,
      })),
    ].sort((a, b) => (b.tarih || '').localeCompare(a.tarih || ''));

    return { odenenler, kesilenler, merged };
  }, [detailPersonel, odenenList, kesilenList]);

  // Güncel detailPersonel senkronizasyonu
  useEffect(() => {
    if (!detailPersonel) return;
    const fresh = bakiyeList.find((b) => b.tcno === detailPersonel.tcno);
    if (fresh) {
      setDetailPersonel(fresh);
    }
  }, [bakiyeList]);

  const handleSavePersonelInfo = async () => {
    if (!detailPersonel) return;
    const newTc = editInfoTc.trim();
    const newAd = editInfoAd.trim().toLocaleUpperCase('tr-TR');
    const newSantiye = editInfoSantiye.trim().toLocaleUpperCase('tr-TR');
    if (!newTc || newTc.length !== 11 || !newAd || !newSantiye) {
      showToast('Lütfen geçerli TC (11 hane), Ad Soyad ve Şantiye giriniz.', 'error');
      return;
    }
    setIsSavingPersonelInfo(true);
    playClickSound();
    try {
      const res = await updatePersonelAvansPersonelInfoInSupabase(
        detailPersonel.tcno,
        detailPersonel.adisoyadi,
        { tcno: newTc, adisoyadi: newAd, santiyesi: newSantiye }
      );
      if (!res.success) {
        showToast(`Personel bilgisi güncellenemedi: ${res.error || 'Hata'}`, 'error');
        return;
      }
      setEditingPersonelInfo(false);
      showToast('Personelin tüm avans kayıtlarındaki bilgileri güncellendi.');
      await loadAllData(false);
    } finally {
      setIsSavingPersonelInfo(false);
    }
  };

  // Excel Dışa Aktarım (3 Sayfalı Kapsamlı Rapor)
  const handleExportExcel = () => {
    playClickSound();
    try {
      const wb = XLSX.utils.book_new();

      const bakiyeSheetData = filteredBakiye.map((r, i) => ({
        'Sıra': i + 1,
        'TC Kimlik No': r.tcno,
        'Personel Adı Soyadı': r.adisoyadi,
        'Şantiyesi': r.santiyesi,
        'Toplam Ödenen (₺)': Number(r.toplam_odenen) || 0,
        'Toplam Kesilen (₺)': Number(r.toplam_kesilen) || 0,
        'Kalan Avans Bakiyesi (₺)': Number(r.kalan_avans_bakiyesi) || 0,
      }));
      const wsBakiye = XLSX.utils.json_to_sheet(bakiyeSheetData);
      XLSX.utils.book_append_sheet(wb, wsBakiye, 'Avans Bakiye Özeti');

      const odenenSheetData = filteredOdenen.map((r, i) => ({
        'Sıra': i + 1,
        'Tarih': formatDateTR(r.tarih),
        'TC Kimlik No': r.tcno,
        'Personel Adı Soyadı': r.adisoyadi,
        'Şantiyesi': r.santiyesi,
        'Ödenen Tutar (₺)': Number(r.odenen) || 0,
        'Açıklama': r.aciklama || '',
      }));
      const wsOdenen = XLSX.utils.json_to_sheet(odenenSheetData);
      XLSX.utils.book_append_sheet(wb, wsOdenen, 'Ödenen Avanslar');

      const kesilenSheetData = filteredKesilen.map((r, i) => ({
        'Sıra': i + 1,
        'Tarih': formatDateTR(r.tarih),
        'Bordro Dönemi': r.bordro_donemi || '',
        'TC Kimlik No': r.tcno,
        'Personel Adı Soyadı': r.adisoyadi,
        'Şantiyesi': r.santiyesi,
        'Kesilen Tutar (₺)': Number(r.kesilen) || 0,
        'Açıklama': r.aciklama || '',
      }));
      const wsKesilen = XLSX.utils.json_to_sheet(kesilenSheetData);
      XLSX.utils.book_append_sheet(wb, wsKesilen, 'Kesilen Avanslar');

      const dateTag = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `Ozka_Personel_Avans_Raporu_${dateTag}.xlsx`);
      showToast('Excel raporu başarıyla indirildi.');
    } catch {
      showToast('Excel dosyası oluşturulurken hata oluştu.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#030712] text-slate-100 relative overflow-x-hidden">
      {/* Arka Plan Ambiyansı */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0 print:hidden">
        <div className="absolute -top-32 left-[-10%] w-[520px] h-[520px] bg-indigo-600/12 rounded-full blur-[130px]" />
        <div className="absolute bottom-[-15%] right-[-10%] w-[540px] h-[540px] bg-blue-500/10 rounded-full blur-[130px]" />
      </div>

      <div className="relative z-10 flex flex-col min-h-screen">
        {/* ÜST BAŞLIK ÇUBUĞU */}
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#050914]/90 backdrop-blur-xl print:static print:bg-white print:text-slate-900">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  onBack();
                }}
                className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-all active:scale-95 print:hidden"
                title="Ödeme Talepleri Ekranına Dön"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <OzkaLogo size="sm" />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-base sm:text-xl font-black tracking-wide text-white print:text-slate-900">
                    PERSONEL AVANS SİSTEMİ
                  </h1>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 print:hidden">
                    Avans & Bakiye Takibi
                  </span>
                </div>
                <p className="text-xs text-slate-400 truncate print:text-slate-600">
                  Ödenen avanslar, kesilen / mahsup tutarları ve personel bazlı net kalan avans bakiyeleri
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap print:hidden">
              <button
                type="button"
                onClick={() => openAddOdenenModal()}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg shadow-indigo-500/25 border border-indigo-400/40 transition-all flex items-center gap-1.5 active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>Ödenen Avans Ekle</span>
              </button>

              <button
                type="button"
                onClick={() => openAddKesilenModal()}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-500/20 border border-emerald-400/40 transition-all flex items-center gap-1.5 active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>Kesinti / Mahsup Ekle</span>
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-emerald-500/15 text-slate-200 hover:text-emerald-300 border border-white/10 hover:border-emerald-500/30 transition-all flex items-center gap-1.5"
                title="Excel olarak indir (3 Sayfa)"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Excel</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  window.print();
                }}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 transition-all flex items-center gap-1.5"
                title="Yazdır"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Yazdır</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  loadAllData(true);
                }}
                disabled={refreshing}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 border border-indigo-500/30 transition-all flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Yenile</span>
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 flex-1">
          {/* Bildirim Toast */}
          <AnimatePresence>
            {toast && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs sm:text-sm shadow-xl print:hidden ${
                  toast.type === 'error'
                    ? 'bg-rose-950/85 border-rose-500/40 text-rose-200'
                    : 'bg-emerald-950/85 border-emerald-500/40 text-emerald-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {toast.type === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  <span>{toast.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {loadError && (
            <div className="p-4 rounded-2xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs sm:text-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={() => loadAllData(true)}
                className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-bold"
              >
                Tekrar Dene
              </button>
            </div>
          )}

          {/* KPI KARTLARI */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-gradient-to-br from-blue-950/60 via-slate-900/80 to-indigo-950/50 border border-blue-500/30 p-4 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-300">
                  Toplam Ödenen Avans
                </span>
                <div className="w-8 h-8 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-300">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2.5 text-2xl font-black text-white tabular-nums">
                {formatTRY(stats.toplamOdenen)}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Toplam {stats.odenenAdet} adet ödeme işlemi
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-emerald-950/60 via-slate-900/80 to-teal-950/50 border border-emerald-500/30 p-4 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  Toplam Kesilen / Mahsup
                </span>
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
                  <TrendingDown className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2.5 text-2xl font-black text-white tabular-nums">
                {formatTRY(stats.toplamKesilen)}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Toplam {stats.kesilenAdet} adet kesinti kaydı
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-amber-950/60 via-slate-900/80 to-orange-950/50 border border-amber-500/35 p-4 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Net Kalan Avans Bakiyesi
                </span>
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-300">
                  <Wallet className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2.5 text-2xl font-black text-amber-300 tabular-nums">
                {formatTRY(stats.netKalan)}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Ödenen eksi kesilen net avans alacağı
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-violet-950/60 via-slate-900/80 to-purple-950/50 border border-violet-500/30 p-4 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-violet-300">
                  Avans Kayıtlı Personel
                </span>
                <div className="w-8 h-8 rounded-xl bg-violet-500/20 border border-violet-400/30 flex items-center justify-center text-violet-300">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2.5 text-2xl font-black text-white tabular-nums">
                {stats.personelSayisi} Personel
              </div>
              <div className="mt-1 text-xs text-slate-400">
                {stats.bakiyeOlanCount} personelin kalan bakiyesi mevcut
              </div>
            </div>
          </div>

          {/* SEKMELER VE ARAMA / FİLTRE ÇUBUĞU */}
          <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-4 space-y-4 backdrop-blur-md print:hidden">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Sekmeler */}
              <div className="flex flex-wrap items-center gap-2 p-1 rounded-xl bg-black/40 border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setActiveTab('bakiye');
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${
                    activeTab === 'bakiye'
                      ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>Avans Bakiye Özeti</span>
                  <span className="px-1.5 py-0.5 rounded bg-black/30 text-[11px] tabular-nums">
                    {bakiyeList.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setActiveTab('odenenler');
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${
                    activeTab === 'odenenler'
                      ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Ödenen Avanslar</span>
                  <span className="px-1.5 py-0.5 rounded bg-black/30 text-[11px] tabular-nums">
                    {odenenList.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setActiveTab('kesilenler');
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${
                    activeTab === 'kesilenler'
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <TrendingDown className="w-3.5 h-3.5" />
                  <span>Kesilen Avanslar</span>
                  <span className="px-1.5 py-0.5 rounded bg-black/30 text-[11px] tabular-nums">
                    {kesilenList.length}
                  </span>
                </button>
              </div>

              {/* Arama & Şantiye Filtresi */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:max-w-2xl">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="TC No, Ad Soyad, Şantiye veya Açıklama ara..."
                    className="w-full pl-10 pr-8 py-2 rounded-xl bg-black/40 border border-white/15 focus:border-indigo-400 focus:outline-none text-xs sm:text-sm text-white placeholder-slate-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="relative min-w-[200px]">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={selectedSantiye}
                    onChange={(e) => setSelectedSantiye(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 rounded-xl bg-black/40 border border-white/15 focus:border-indigo-400 focus:outline-none text-xs sm:text-sm text-white"
                  >
                    <option value="TÜMÜ">Tüm Şantiyeler</option>
                    {santiyeListesi.map((site) => (
                      <option key={site} value={site}>
                        {site}
                      </option>
                    ))}
                  </select>
                </div>

                {activeTab === 'bakiye' && (
                  <select
                    value={bakiyeDurumFilter}
                    onChange={(e) =>
                      setBakiyeDurumFilter(e.target.value as 'all' | 'positive' | 'settled')
                    }
                    className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 focus:border-indigo-400 focus:outline-none text-xs sm:text-sm text-white"
                  >
                    <option value="all">Tüm Bakiyeler</option>
                    <option value="positive">Bakiyesi Olanlar (&gt; 0)</option>
                    <option value="settled">Kapanmış / Sıfır (≤ 0)</option>
                  </select>
                )}
              </div>
            </div>
          </div>

          {/* İÇERİK TABLOLARI */}
          <div className="rounded-2xl bg-slate-900/75 border border-white/10 shadow-2xl overflow-hidden backdrop-blur-md">
            {loading ? (
              <div className="p-16 text-center space-y-3">
                <RefreshCw className="w-8 h-8 text-indigo-400 animate-spin mx-auto" />
                <p className="text-sm text-slate-300 font-medium">
                  Personel avans ve bakiye verileri yükleniyor...
                </p>
              </div>
            ) : (
              <>
                {/* TAB 1: AVANS BAKİYE ÖZETİ (v_personel_avans_bakiye) */}
                {activeTab === 'bakiye' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/10 bg-white/[0.04] text-[11px] font-bold uppercase tracking-wider text-slate-300">
                          <th className="py-3.5 px-4 w-12">#</th>
                          <th className="py-3.5 px-4">TC Kimlik No</th>
                          <th className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => toggleSort('adisoyadi')}
                              className="inline-flex items-center gap-1 hover:text-white"
                            >
                              <span>Personel Adı Soyadı</span>
                              <ArrowUpDown className="w-3 h-3 opacity-60" />
                            </button>
                          </th>
                          <th className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => toggleSort('santiyesi')}
                              className="inline-flex items-center gap-1 hover:text-white"
                            >
                              <span>Şantiyesi</span>
                              <ArrowUpDown className="w-3 h-3 opacity-60" />
                            </button>
                          </th>
                          <th className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => toggleSort('toplam_odenen')}
                              className="inline-flex items-center gap-1 hover:text-white ml-auto"
                            >
                              <span>Toplam Ödenen</span>
                              <ArrowUpDown className="w-3 h-3 opacity-60" />
                            </button>
                          </th>
                          <th className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => toggleSort('toplam_kesilen')}
                              className="inline-flex items-center gap-1 hover:text-white ml-auto"
                            >
                              <span>Toplam Kesilen</span>
                              <ArrowUpDown className="w-3 h-3 opacity-60" />
                            </button>
                          </th>
                          <th className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => toggleSort('kalan_avans_bakiyesi')}
                              className="inline-flex items-center gap-1 hover:text-white ml-auto"
                            >
                              <span>Kalan Avans Bakiyesi</span>
                              <ArrowUpDown className="w-3 h-3 opacity-60" />
                            </button>
                          </th>
                          <th className="py-3.5 px-4 text-right print:hidden">İşlemler</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 text-xs sm:text-sm">
                        {filteredBakiye.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-14 text-center text-slate-400">
                              Arama kriterlerine uygun avans bakiye kaydı bulunamadı.
                            </td>
                          </tr>
                        ) : (
                          filteredBakiye.map((row, index) => {
                            const kalan = Number(row.kalan_avans_bakiyesi) || 0;
                            return (
                              <tr
                                key={`${row.tcno}-${index}`}
                                onClick={() => {
                                  playClickSound();
                                  setDetailPersonel(row);
                                  setEditingPersonelInfo(false);
                                }}
                                className="hover:bg-indigo-500/10 transition-colors cursor-pointer group"
                              >
                                <td className="py-3 px-4 text-slate-500 font-mono text-xs">
                                  {index + 1}
                                </td>
                                <td className="py-3 px-4 font-mono text-xs text-slate-300">
                                  {row.tcno || '-'}
                                </td>
                                <td className="py-3 px-4 font-bold text-white group-hover:text-indigo-300 transition-colors">
                                  {row.adisoyadi}
                                </td>
                                <td className="py-3 px-4">
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 text-slate-200">
                                    <Building2 className="w-3 h-3 text-indigo-400" />
                                    {row.santiyesi || '-'}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right font-semibold text-blue-300 tabular-nums">
                                  {formatTRY(row.toplam_odenen)}
                                </td>
                                <td className="py-3 px-4 text-right font-semibold text-emerald-300 tabular-nums">
                                  {formatTRY(row.toplam_kesilen)}
                                </td>
                                <td className="py-3 px-4 text-right tabular-nums">
                                  <span
                                    className={`inline-block px-2.5 py-1 rounded-lg text-xs font-black border ${
                                      kalan > 0
                                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                        : kalan < 0
                                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                    }`}
                                  >
                                    {formatTRY(kalan)}
                                  </span>
                                </td>
                                <td
                                  className="py-3 px-4 text-right print:hidden"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        playClickSound();
                                        setDetailPersonel(row);
                                        setEditingPersonelInfo(false);
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-200 border border-indigo-500/30 transition-all inline-flex items-center gap-1"
                                      title="Personel Avans Ekstresi"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>Ekstre</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openAddOdenenModal({
                                          tcno: row.tcno,
                                          adisoyadi: row.adisoyadi,
                                          santiyesi: row.santiyesi,
                                        })
                                      }
                                      className="px-2 py-1.5 rounded-lg text-xs font-semibold bg-blue-500/20 hover:bg-blue-500/35 text-blue-200 border border-blue-500/30 transition-all"
                                      title="Bu personele yeni ödenen avans ekle"
                                    >
                                      + Öde
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openAddKesilenModal({
                                          tcno: row.tcno,
                                          adisoyadi: row.adisoyadi,
                                          santiyesi: row.santiyesi,
                                          tutar: kalan > 0 ? kalan : undefined,
                                        })
                                      }
                                      className="px-2 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-500/30 transition-all"
                                      title="Bu personelden kesinti / mahsup ekle"
                                    >
                                      + Kes
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                      {filteredBakiye.length > 0 && (
                        <tfoot>
                          <tr className="border-t-2 border-white/15 bg-white/[0.04] font-black text-xs sm:text-sm">
                            <td colSpan={4} className="py-3.5 px-4 text-right text-slate-300">
                              FİLTRELİ TOPLAM ({filteredBakiye.length} Personel):
                            </td>
                            <td className="py-3.5 px-4 text-right text-blue-300 tabular-nums">
                              {formatTRY(filteredBakiyeSums.odenen)}
                            </td>
                            <td className="py-3.5 px-4 text-right text-emerald-300 tabular-nums">
                              {formatTRY(filteredBakiyeSums.kesilen)}
                            </td>
                            <td className="py-3.5 px-4 text-right text-amber-300 tabular-nums">
                              {formatTRY(filteredBakiyeSums.kalan)}
                            </td>
                            <td className="print:hidden" />
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                )}

                {/* TAB 2: ÖDENEN AVANSLAR (personelavans) */}
                {activeTab === 'odenenler' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/10 bg-white/[0.04] text-[11px] font-bold uppercase tracking-wider text-slate-300">
                          <th className="py-3.5 px-4 w-12">#</th>
                          <th className="py-3.5 px-4">Tarih</th>
                          <th className="py-3.5 px-4">TC Kimlik No</th>
                          <th className="py-3.5 px-4">Personel Adı Soyadı</th>
                          <th className="py-3.5 px-4">Şantiyesi</th>
                          <th className="py-3.5 px-4 text-right">Ödenen Tutar</th>
                          <th className="py-3.5 px-4">Açıklama</th>
                          <th className="py-3.5 px-4 text-right print:hidden">İşlemler</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 text-xs sm:text-sm">
                        {filteredOdenen.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-14 text-center text-slate-400">
                              Arama kriterlerine uygun ödenen avans kaydı bulunamadı.
                            </td>
                          </tr>
                        ) : (
                          filteredOdenen.map((row, index) => (
                            <tr
                              key={row.id ?? `${row.tcno}-${index}`}
                              className="hover:bg-blue-500/10 transition-colors"
                            >
                              <td className="py-3 px-4 text-slate-500 font-mono text-xs">
                                {index + 1}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap text-slate-300 text-xs">
                                <span className="inline-flex items-center gap-1.5">
                                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                                  {formatDateTR(row.tarih)}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-mono text-xs text-slate-300">
                                {row.tcno}
                              </td>
                              <td className="py-3 px-4 font-bold text-white">{row.adisoyadi}</td>
                              <td className="py-3 px-4">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 text-slate-200">
                                  <Building2 className="w-3 h-3 text-blue-400" />
                                  {row.santiyesi}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right font-black text-blue-300 tabular-nums">
                                {formatTRY(row.odenen)}
                              </td>
                              <td className="py-3 px-4 text-xs text-slate-300 max-w-xs truncate">
                                {row.aciklama || '-'}
                              </td>
                              <td className="py-3 px-4 text-right print:hidden">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openEditOdenenModal(row)}
                                    className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 transition-all"
                                    title="Düzenle"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  {row.id !== undefined && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        playClickSound();
                                        setDeleteTarget({
                                          type: 'odenen',
                                          id: row.id!,
                                          label: `${row.adisoyadi} (${formatDateTR(row.tarih)})`,
                                          amount: Number(row.odenen) || 0,
                                        });
                                      }}
                                      className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 transition-all"
                                      title="Sil"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      {filteredOdenen.length > 0 && (
                        <tfoot>
                          <tr className="border-t-2 border-white/15 bg-white/[0.04] font-black text-xs sm:text-sm">
                            <td colSpan={5} className="py-3.5 px-4 text-right text-slate-300">
                              FİLTRELİ ÖDENEN TOPLAMI ({filteredOdenen.length} Kayıt):
                            </td>
                            <td className="py-3.5 px-4 text-right text-blue-300 tabular-nums">
                              {formatTRY(filteredOdenenSum)}
                            </td>
                            <td colSpan={2} />
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                )}

                {/* TAB 3: KESİLEN AVANSLAR (personelavanskesilen) */}
                {activeTab === 'kesilenler' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/10 bg-white/[0.04] text-[11px] font-bold uppercase tracking-wider text-slate-300">
                          <th className="py-3.5 px-4 w-12">#</th>
                          <th className="py-3.5 px-4">Tarih</th>
                          <th className="py-3.5 px-4">Bordro Dönemi</th>
                          <th className="py-3.5 px-4">TC Kimlik No</th>
                          <th className="py-3.5 px-4">Personel Adı Soyadı</th>
                          <th className="py-3.5 px-4">Şantiyesi</th>
                          <th className="py-3.5 px-4 text-right">Kesilen Tutar</th>
                          <th className="py-3.5 px-4">Açıklama</th>
                          <th className="py-3.5 px-4 text-right print:hidden">İşlemler</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 text-xs sm:text-sm">
                        {filteredKesilen.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="py-14 text-center text-slate-400">
                              Arama kriterlerine uygun kesilen avans kaydı bulunamadı.
                            </td>
                          </tr>
                        ) : (
                          filteredKesilen.map((row, index) => (
                            <tr
                              key={row.id ?? `${row.tcno}-${index}`}
                              className="hover:bg-emerald-500/10 transition-colors"
                            >
                              <td className="py-3 px-4 text-slate-500 font-mono text-xs">
                                {index + 1}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap text-slate-300 text-xs">
                                <span className="inline-flex items-center gap-1.5">
                                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                                  {formatDateTR(row.tarih)}
                                </span>
                              </td>
                              <td className="py-3 px-4">
                                <span className="px-2 py-0.5 rounded-md text-xs font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                  {row.bordro_donemi || '-'}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-mono text-xs text-slate-300">
                                {row.tcno}
                              </td>
                              <td className="py-3 px-4 font-bold text-white">{row.adisoyadi}</td>
                              <td className="py-3 px-4">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 text-slate-200">
                                  <Building2 className="w-3 h-3 text-emerald-400" />
                                  {row.santiyesi}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right font-black text-emerald-300 tabular-nums">
                                {formatTRY(row.kesilen)}
                              </td>
                              <td className="py-3 px-4 text-xs text-slate-300 max-w-xs truncate">
                                {row.aciklama || '-'}
                              </td>
                              <td className="py-3 px-4 text-right print:hidden">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openEditKesilenModal(row)}
                                    className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 transition-all"
                                    title="Düzenle"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  {row.id !== undefined && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        playClickSound();
                                        setDeleteTarget({
                                          type: 'kesilen',
                                          id: row.id!,
                                          label: `${row.adisoyadi} (${formatDateTR(row.tarih)})`,
                                          amount: Number(row.kesilen) || 0,
                                        });
                                      }}
                                      className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 transition-all"
                                      title="Sil"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      {filteredKesilen.length > 0 && (
                        <tfoot>
                          <tr className="border-t-2 border-white/15 bg-white/[0.04] font-black text-xs sm:text-sm">
                            <td colSpan={6} className="py-3.5 px-4 text-right text-slate-300">
                              FİLTRELİ KESİLEN TOPLAMI ({filteredKesilen.length} Kayıt):
                            </td>
                            <td className="py-3.5 px-4 text-right text-emerald-300 tabular-nums">
                              {formatTRY(filteredKesilenSum)}
                            </td>
                            <td colSpan={2} />
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>

      {/* ÖDENEN / KESİLEN AVANS EKLEME VE DÜZENLEME MODALI */}
      <AnimatePresence>
        {txModalMode && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto print:hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="w-full max-w-xl rounded-3xl bg-[#0b1120] border border-white/15 shadow-2xl p-6 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center text-white ${
                      txModalMode.includes('odenen')
                        ? 'bg-gradient-to-br from-blue-600 to-indigo-600'
                        : 'bg-gradient-to-br from-emerald-600 to-teal-600'
                    }`}
                  >
                    {txModalMode.includes('odenen') ? (
                      <TrendingUp className="w-5 h-5" />
                    ) : (
                      <TrendingDown className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-white">
                      {txModalMode === 'add-odenen' && 'Yeni Ödenen Avans Kaydı'}
                      {txModalMode === 'edit-odenen' && 'Ödenen Avans Kaydını Düzenle'}
                      {txModalMode === 'add-kesilen' && 'Yeni Avans Kesintisi / Mahsup Kaydı'}
                      {txModalMode === 'edit-kesilen' && 'Kesilen Avans Kaydını Düzenle'}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {txModalMode.includes('odenen')
                        ? 'Personele ödenen avans tutarı bakiyeye otomatik eklenir.'
                        : 'Personelden kesilen tutar kalan avans bakiyesinden düşülür.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTxModalMode(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveTx} className="space-y-4">
                {/* Hızlı Personel Seçici */}
                {(txModalMode === 'add-odenen' || txModalMode === 'add-kesilen') &&
                  knownPersoneller.length > 0 && (
                    <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Kayıtlı Personelden Hızlı Seç (İsteğe Bağlı)</span>
                      </label>
                      <input
                        type="text"
                        value={personelPickerSearch}
                        onChange={(e) => setPersonelPickerSearch(e.target.value)}
                        placeholder="Personel adı veya TC yazarak seçiniz..."
                        className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {filteredPersonelSuggestions.map((p) => (
                          <button
                            key={`${p.tcno}-${p.adisoyadi}`}
                            type="button"
                            onClick={() => {
                              playClickSound();
                              setFormTcno(p.tcno);
                              setFormAdSoyad(p.adisoyadi);
                              setFormSantiye(p.santiyesi);
                            }}
                            className="px-2.5 py-1 rounded-lg text-[11px] bg-indigo-500/15 hover:bg-indigo-500/30 border border-indigo-500/30 text-indigo-200 transition-colors"
                          >
                            {p.adisoyadi} {p.santiyesi ? `(${p.santiyesi})` : ''}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      TC Kimlik No <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={formTcno}
                      onChange={(e) => handleTcInputChange(e.target.value)}
                      maxLength={11}
                      placeholder="11 haneli TC No"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 focus:border-indigo-400 focus:outline-none text-sm font-mono text-white"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      Personel Adı Soyadı <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={formAdSoyad}
                      onChange={(e) => setFormAdSoyad(e.target.value)}
                      placeholder="Örn: AHMET YILMAZ"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 focus:border-indigo-400 focus:outline-none text-sm text-white"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      Şantiyesi <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      list="avans-santiye-options"
                      value={formSantiye}
                      onChange={(e) => setFormSantiye(e.target.value)}
                      placeholder="Şantiye adı seçin veya yazın"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 focus:border-indigo-400 focus:outline-none text-sm text-white"
                      required
                    />
                    <datalist id="avans-santiye-options">
                      {santiyeListesi.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      {txModalMode.includes('odenen') ? 'Ödenen Tutar (₺)' : 'Kesilen Tutar (₺)'}{' '}
                      <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={formTutar}
                      onChange={(e) => setFormTutar(e.target.value)}
                      placeholder="Örn: 15000"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 focus:border-indigo-400 focus:outline-none text-sm font-bold text-white tabular-nums"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      İşlem Tarihi
                    </label>
                    <input
                      type="date"
                      value={formTarih}
                      onChange={(e) => setFormTarih(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 focus:border-indigo-400 focus:outline-none text-sm text-white"
                    />
                  </div>

                  {txModalMode.includes('kesilen') ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1.5">
                        Bordro Dönemi (YYYY-AA)
                      </label>
                      <input
                        type="text"
                        value={formBordroDonemi}
                        onChange={(e) => setFormBordroDonemi(e.target.value)}
                        placeholder="Örn: 2026-11"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 focus:border-indigo-400 focus:outline-none text-sm font-mono text-white"
                      />
                    </div>
                  ) : (
                    <div />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Açıklama
                  </label>
                  <textarea
                    rows={2}
                    value={formAciklama}
                    onChange={(e) => setFormAciklama(e.target.value)}
                    placeholder="Ödeme / kesinti açıklaması..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 focus:border-indigo-400 focus:outline-none text-sm text-white resize-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setTxModalMode(null)}
                    className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/10"
                  >
                    İptal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingTx}
                    className={`px-5 py-2.5 rounded-xl text-xs font-bold text-white flex items-center gap-2 shadow-lg transition-all disabled:opacity-50 ${
                      txModalMode.includes('odenen')
                        ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500'
                        : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500'
                    }`}
                  >
                    {isSavingTx ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    <span>{editingTxId !== null ? 'Güncelle' : 'Kaydet'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PERSONEL AVANS EKSTRESİ DETAY MODALI */}
      <AnimatePresence>
        {detailPersonel && (
          <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto print:hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl bg-[#0b1120] border border-indigo-500/35 shadow-2xl overflow-hidden"
            >
              <div className="p-5 sm:p-6 border-b border-white/10 flex flex-wrap items-start justify-between gap-4 bg-gradient-to-r from-indigo-950/60 to-slate-900">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-lg sm:text-xl font-black text-white">
                      {detailPersonel.adisoyadi}
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono bg-white/10 text-slate-200 border border-white/10">
                      TC: {detailPersonel.tcno}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-500/30">
                      {detailPersonel.santiyesi}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Personele ait tüm ödenen avans ve kesinti hareketleri
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setEditInfoTc(detailPersonel.tcno);
                      setEditInfoAd(detailPersonel.adisoyadi);
                      setEditInfoSantiye(detailPersonel.santiyesi);
                      setEditingPersonelInfo((prev) => !prev);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-slate-200 border border-white/15 flex items-center gap-1.5"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Bilgi Güncelle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailPersonel(null)}
                    className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
                {editingPersonelInfo && (
                  <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-3">
                    <div className="text-xs font-bold text-amber-300">
                      Personel Genel Bilgisini Güncelle (Tüm avans ve kesinti kayıtlarında güncellenir)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={editInfoTc}
                        onChange={(e) => setEditInfoTc(e.target.value.replace(/\D/g, '').slice(0, 11))}
                        placeholder="TC Kimlik No"
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs font-mono text-white"
                      />
                      <input
                        type="text"
                        value={editInfoAd}
                        onChange={(e) => setEditInfoAd(e.target.value)}
                        placeholder="Adı Soyadı"
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
                      />
                      <input
                        type="text"
                        list="avans-santiye-options"
                        value={editInfoSantiye}
                        onChange={(e) => setEditInfoSantiye(e.target.value)}
                        placeholder="Şantiyesi"
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingPersonelInfo(false)}
                        className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-white/10"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="button"
                        disabled={isSavingPersonelInfo}
                        onClick={handleSavePersonelInfo}
                        className="px-4 py-1.5 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50"
                      >
                        {isSavingPersonelInfo ? 'Kaydediliyor...' : 'Bilgileri Kaydet'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Personel Özet Kutuları */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/30">
                    <div className="text-[11px] font-bold text-blue-300 uppercase">Toplam Ödenen</div>
                    <div className="mt-1 text-xl font-black text-white tabular-nums">
                      {formatTRY(detailPersonel.toplam_odenen)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                    <div className="text-[11px] font-bold text-emerald-300 uppercase">Toplam Kesilen</div>
                    <div className="mt-1 text-xl font-black text-white tabular-nums">
                      {formatTRY(detailPersonel.toplam_kesilen)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35">
                    <div className="text-[11px] font-bold text-amber-300 uppercase">Kalan Avans Bakiyesi</div>
                    <div className="mt-1 text-xl font-black text-amber-300 tabular-nums">
                      {formatTRY(detailPersonel.kalan_avans_bakiyesi)}
                    </div>
                  </div>
                </div>

                {/* Hızlı Aksiyon Butonları */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      openAddOdenenModal({
                        tcno: detailPersonel.tcno,
                        adisoyadi: detailPersonel.adisoyadi,
                        santiyesi: detailPersonel.santiyesi,
                      })
                    }
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Yeni Ödenen Avans Ekle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openAddKesilenModal({
                        tcno: detailPersonel.tcno,
                        adisoyadi: detailPersonel.adisoyadi,
                        santiyesi: detailPersonel.santiyesi,
                        tutar:
                          Number(detailPersonel.kalan_avans_bakiyesi) > 0
                            ? Number(detailPersonel.kalan_avans_bakiyesi)
                            : undefined,
                      })
                    }
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Yeni Kesinti / Mahsup Ekle</span>
                  </button>
                </div>

                {/* Hareketler Tablosu */}
                <div className="rounded-2xl border border-white/10 overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-white/[0.04] border-b border-white/10 text-[11px] font-bold uppercase text-slate-300">
                        <th className="py-3 px-4">Tür</th>
                        <th className="py-3 px-4">Tarih</th>
                        <th className="py-3 px-4">Bordro Dönemi</th>
                        <th className="py-3 px-4">Açıklama</th>
                        <th className="py-3 px-4 text-right">Tutar</th>
                        <th className="py-3 px-4 text-right">İşlem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {detailTransactions.merged.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            Bu personele ait hareket bulunamadı.
                          </td>
                        </tr>
                      ) : (
                        detailTransactions.merged.map((tx, i) => (
                          <tr key={`${tx.kind}-${tx.id ?? i}`} className="hover:bg-white/[0.03]">
                            <td className="py-2.5 px-4">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                  tx.kind === 'odenen'
                                    ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                }`}
                              >
                                {tx.kind === 'odenen' ? 'ÖDENEN' : 'KESİLEN'}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-slate-300 text-xs">
                              {formatDateTR(tx.tarih)}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-xs text-slate-300">
                              {tx.bordro_donemi}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-300">{tx.aciklama}</td>
                            <td
                              className={`py-2.5 px-4 text-right font-bold tabular-nums ${
                                tx.kind === 'odenen' ? 'text-blue-300' : 'text-emerald-300'
                              }`}
                            >
                              {tx.kind === 'odenen' ? '+' : '-'} {formatTRY(tx.tutar)}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (tx.kind === 'odenen') {
                                      openEditOdenenModal(tx.raw as PersonelAvansOdenenRow);
                                    } else {
                                      openEditKesilenModal(tx.raw as PersonelAvansKesilenRow);
                                    }
                                  }}
                                  className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30"
                                  title="Düzenle"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                {tx.id !== undefined && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteTarget({
                                        type: tx.kind,
                                        id: tx.id!,
                                        label: `${detailPersonel.adisoyadi} (${formatDateTR(tx.tarih)})`,
                                        amount: tx.tutar,
                                      })
                                    }
                                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30"
                                    title="Sil"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SİLME ONAY MODALI (window.confirm yerine) */}
      <AnimatePresence>
        {deleteTarget && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md print:hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md rounded-2xl bg-[#0e1424] border border-rose-500/40 shadow-2xl p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/35 flex items-center justify-center text-rose-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-black text-white">Avans Kaydını Sil</h4>
                  <p className="text-xs text-slate-300 mt-1">
                    <strong>{deleteTarget.label}</strong> kaydına ait{' '}
                    <strong>{formatTRY(deleteTarget.amount)}</strong> tutarındaki{' '}
                    {deleteTarget.type === 'odenen' ? 'ödenen avans' : 'kesinti'} işlemini silmek
                    istediğinize emin misiniz?
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  disabled={isDeleting}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/10"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isDeleting ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>Evet, Sil</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default PersonelAvansBakiyeScreen;
