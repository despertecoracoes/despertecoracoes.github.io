import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Flame,
  Gift,
  Heart,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  Sparkles,
  Video,
  Wine,
} from 'lucide-react';
import {
  AvailabilityResponse,
  Booking,
  GiftOption,
  InstagramPost,
  PropertyType,
} from '../types/booking';
import {
  buildCompanyWhatsappUrl,
  calculatePrices,
  COMPANY_ADDRESS,
  COMPANY_WHATSAPP_DISPLAY,
  formatBRL,
  getBlockedDateReason,
  getBookingLeadTimeError,
  getRecifeDateString,
  getSlotCutoffReason,
  GIFT_OPTIONS,
  RESERVATION_DEPOSIT_BRL,
  STANDARD_TIME_SLOTS,
} from '../constants/pricing';
import {
  AddressPriceResult,
  calculateAddressPrice,
  lookupCep,
  SUGGESTED_CITIES,
  SUGGESTED_NEIGHBORHOODS,
} from '../lib/addressPricing';
import { User } from 'firebase/auth';
import {
  fetchAvailability,
  fetchInstagramPosts,
  subscribeAvailability,
} from '../lib/api';
import { PrivacyModal } from './PrivacyModal';
import HERO_IMAGE from '../assets/images/hero_carro_desperte.jpg';

const FAQ_ITEMS = [
  {
    question: 'Quanto tempo dura a homenagem ao vivo?',
    answer:
      'Em média de 30 a 50 minutos no local, com locução ao vivo, 3 músicas escolhidas por você, leitura da mensagem personalizada, entrega do mimo em mãos e 3 queimas de fogos (quando selecionadas).',
  },
  {
    question: 'Como funciona o sinal de R$ 50,00 via Pix para confirmar?',
    answer:
      'Você consulta o horário disponível e o valor pelo endereço aqui no site e continua o atendimento no WhatsApp. Para confirmar a reserva em definitivo, solicitamos um sinal de R$ 50,00 via Pix e o restante pode ser acertado no dia.',
  },
  {
    question: 'Preciso fazer cadastro ou login no site para agendar?',
    answer:
      'Não! Aqui no site você só escolhe a data e o horário livre, informa o endereço para ver o valor na hora e vai direto para o WhatsApp com tudo preenchido para nossa equipe finalizar com você.',
  },
  {
    question: 'Vocês atendem prédios, condomínios fechados e locais de trabalho?',
    answer:
      'Sim. Atendemos casas, prédios, condomínios e estabelecimentos comerciais. Avisamos pelo WhatsApp minutos antes da chegada para você chamar o(a) homenageado(a) até a portaria, varanda ou frente do local.',
  },
  {
    question: 'Os fogos de artifício são obrigatórios?',
    answer:
      'Não. Os 3 fogos (12x1, Chuva de Prata e Vulcão) já estão inclusos sem custo adicional, mas se o local tiver restrição ou você preferir sem fogos, é só tocar no card de fogos ou avisar no WhatsApp.',
  },
  {
    question: 'Qual a antecedência mínima para agendar?',
    answer:
      'Para os horários exibidos no site, pedimos no mínimo 2 horas de antecedência (ex.: às 12h o site libera a partir das 14h). Se precisar para antes de 2h, fale direto no WhatsApp para consultarmos encaixe.',
  },
  {
    question: 'E se chover ou precisar alterar o horário?',
    answer:
      'Nossa equipe acompanha a previsão com você pelo WhatsApp. Se houver chuva forte que impeça a homenagem com segurança, alinhamos juntos o melhor horário ou nova data.',
  },
];

const HIGHLIGHT_VIDEO_CUTS = [
  {
    id: 'corte-1',
    title: 'Bastidores do Carro de Mensagem',
    occasion: 'Preparação & Som',
    videoSrc: './assets/videos/corte_bastidores_carro.mp4',
    posterSrc: './assets/videos/corte_bastidores_carro.jpg',
  },
  {
    id: 'corte-2',
    title: 'Declaração Emocionante para o Marido',
    occasion: 'Declaração de Amor',
    videoSrc: './assets/videos/corte_declaracao_marido.mp4',
    posterSrc: './assets/videos/corte_declaracao_marido.jpg',
  },
  {
    id: 'corte-3',
    title: 'Surpresa de Aniversário com Bolo',
    occasion: 'Aniversário',
    videoSrc: './assets/videos/corte_aniversario_bolo.mp4',
    posterSrc: './assets/videos/corte_aniversario_bolo.jpg',
  },
  {
    id: 'corte-4',
    title: 'Homenagem em Boa Viagem para Mãe',
    occasion: 'Homenagem Especial',
    videoSrc: './assets/videos/corte_boa_viagem_mae.mp4',
    posterSrc: './assets/videos/corte_boa_viagem_mae.jpg',
  },
  {
    id: 'corte-5',
    title: 'Reconciliação com Microfone ao Vivo',
    occasion: 'Reconciliação',
    videoSrc: './assets/videos/corte_reconciliacao_surpresa.mp4',
    posterSrc: './assets/videos/corte_reconciliacao_surpresa.jpg',
  },
];

const DRAFT_STORAGE_KEY = 'desperte_booking_draft_v2';

const BOOKING_SLIDES = [
  { id: 0, code: '01', shortLabel: 'Data e Horário' },
  { id: 1, code: '02', shortLabel: 'Endereço e Valor' },
] as const;

interface BookingDraft {
  currentStep?: number;
  selectedDate?: string;
  selectedTime?: string;
  cep?: string;
  city?: string;
  neighborhood?: string;
  streetAddress?: string;
  propertyType?: PropertyType;
  referencePoint?: string;
  giftOption?: GiftOption;
  includeFireworks?: boolean;
}

function readSavedDraft(): BookingDraft {
  try {
    const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as BookingDraft;
  } catch {
    return {};
  }
}

function getFirstOpenDateString(): string {
  const now = new Date();
  for (let i = 0; i < 14; i += 1) {
    const candidate = getRecifeDateString(i, now);
    if (getBlockedDateReason(candidate)) continue;
    const hasOpenSlot = STANDARD_TIME_SLOTS.some(
      (slot) => getSlotCutoffReason(candidate, slot, now) === null
    );
    if (hasOpenSlot) return candidate;
  }
  return getRecifeDateString(1, now);
}

function formatDatePtBr(dateStr: string): string {
  const [y, m, d] = dateStr.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

function formatCepInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

function toInstagramEmbedUrl(url: string): string | null {
  const match = url.match(/instagram\.com\/(reel|p|tv)\/([a-zA-Z0-9_\-]+)/i);
  if (!match) return null;
  return `https://www.instagram.com/${match[1].toLowerCase()}/${match[2]}/embed/captioned/`;
}

interface BookingSiteProps {
  user: User | null;
  refreshSignal?: number;
  onBookingCreated: (booking: Booking) => void;
  onOpenAccount: () => void;
}

export const BookingSite: React.FC<BookingSiteProps> = ({
  refreshSignal = 0,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [initialDraft] = useState<BookingDraft>(() => readSavedDraft());
  const [currentStep, setCurrentStep] = useState<number>(() =>
    typeof initialDraft.currentStep === 'number' &&
    initialDraft.currentStep >= 0 &&
    initialDraft.currentStep <= 1
      ? initialDraft.currentStep
      : 0
  );
  const [stepError, setStepError] = useState('');

  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const today = getRecifeDateString(0);
    if (
      initialDraft.selectedDate &&
      initialDraft.selectedDate >= today &&
      !getBlockedDateReason(initialDraft.selectedDate)
    ) {
      return initialDraft.selectedDate;
    }
    return getFirstOpenDateString();
  });
  const [selectedTime, setSelectedTime] = useState<string>(
    () => initialDraft.selectedTime || ''
  );
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState('');

  const [cep, setCep] = useState(() => initialDraft.cep || '');
  const [lookingUpCep, setLookingUpCep] = useState(false);
  const [city, setCity] = useState(() => initialDraft.city || 'Recife');
  const [neighborhood, setNeighborhood] = useState(
    () => initialDraft.neighborhood || ''
  );
  const [streetAddress, setStreetAddress] = useState(
    () => initialDraft.streetAddress || ''
  );
  const [propertyType, setPropertyType] = useState<PropertyType>(
    () => initialDraft.propertyType || 'Casa'
  );
  const [referencePoint, setReferencePoint] = useState(
    () => initialDraft.referencePoint || ''
  );
  const [addressPrice, setAddressPrice] = useState<AddressPriceResult | null>(null);
  const [calculatingPrice, setCalculatingPrice] = useState(false);
  const [priceHint, setPriceHint] = useState('');
  const latestCalcIdRef = useRef(0);
  const wizardTopRef = useRef<HTMLDivElement | null>(null);

  const [giftOption, setGiftOption] = useState<GiftOption>(
    () => initialDraft.giftOption || 'champanhe'
  );
  const [includeFireworks, setIncludeFireworks] = useState<boolean>(
    () => initialDraft.includeFireworks ?? true
  );

  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [instagramPosts, setInstagramPosts] = useState<InstagramPost[]>([]);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  useEffect(() => {
    try {
      const draft: BookingDraft = {
        currentStep,
        selectedDate,
        selectedTime,
        cep,
        city,
        neighborhood,
        streetAddress,
        propertyType,
        referencePoint,
        giftOption,
        includeFireworks,
      };
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // ignore storage quota errors
    }
  }, [
    currentStep,
    selectedDate,
    selectedTime,
    cep,
    city,
    neighborhood,
    streetAddress,
    propertyType,
    referencePoint,
    giftOption,
    includeFireworks,
  ]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!selectedTime) return;
    if (getSlotCutoffReason(selectedDate, selectedTime, new Date(nowTick)) !== null) {
      setSelectedTime('');
    }
  }, [selectedDate, selectedTime, nowTick]);

  const todayRecife = useMemo(
    () => getRecifeDateString(0, new Date(nowTick)),
    [nowTick]
  );

  const quickDates = useMemo(() => {
    const refNow = new Date(nowTick);
    return [
      { label: 'Hoje', date: getRecifeDateString(0, refNow) },
      { label: 'Amanhã', date: getRecifeDateString(1, refNow) },
      { label: 'Em 2 dias', date: getRecifeDateString(2, refNow) },
      { label: 'Próxima semana', date: getRecifeDateString(7, refNow) },
    ].map((item) => ({
      ...item,
      blockedReason: getBlockedDateReason(item.date),
    }));
  }, [nowTick]);

  const selectedDateBlockedReason = useMemo(
    () => availability?.blockedReason ?? getBlockedDateReason(selectedDate),
    [availability?.blockedReason, selectedDate]
  );

  const loadSlots = useCallback(async (dateToLoad: string) => {
    setLoadingSlots(true);
    setSlotsError('');
    try {
      const res = await fetchAvailability(dateToLoad);
      setAvailability(res);
      setSelectedTime((prev) => {
        if (!prev) return '';
        const stillOpen =
          res.slots.some((s) => s.time === prev && s.state === 'available') &&
          getSlotCutoffReason(dateToLoad, prev) === null;
        return stillOpen ? prev : '';
      });
    } catch (err) {
      setSlotsError(
        err instanceof Error ? err.message : 'Falha ao carregar horários.'
      );
    } finally {
      setLoadingSlots(false);
    }
  }, []);

  useEffect(() => {
    setLoadingSlots(true);
    setSlotsError('');
    const unsub = subscribeAvailability(
      selectedDate,
      (res) => {
        setAvailability(res);
        setLoadingSlots(false);
        setSelectedTime((prev) => {
          if (!prev) return '';
          const stillOpen =
            res.slots.some((s) => s.time === prev && s.state === 'available') &&
            getSlotCutoffReason(selectedDate, prev) === null;
          return stillOpen ? prev : '';
        });
      },
      (err) => {
        setSlotsError(err.message || 'Falha ao carregar horários.');
        setLoadingSlots(false);
      }
    );
    return () => unsub();
  }, [selectedDate]);

  useEffect(() => {
    fetchInstagramPosts()
      .then(setInstagramPosts)
      .catch(() => {
        // Public fallback showcase remains visible if unavailable
      });
  }, [refreshSignal]);

  const runAddressCalculation = useCallback(
    async (nextStreet: string, nextNeighborhood: string, nextCity: string) => {
      const hasAddress =
        nextNeighborhood.trim().length >= 2 || nextStreet.trim().length >= 4;
      if (!hasAddress) {
        setAddressPrice(null);
        setPriceHint('');
        return null;
      }

      const calcId = ++latestCalcIdRef.current;
      setCalculatingPrice(true);
      setPriceHint('');
      try {
        const result = await calculateAddressPrice({
          streetAddress: nextStreet,
          neighborhood: nextNeighborhood,
          city: nextCity,
        });
        if (calcId !== latestCalcIdRef.current) return null;
        setAddressPrice(result);
        return result;
      } catch {
        if (calcId === latestCalcIdRef.current) {
          setPriceHint(
            'Não foi possível localizar a distância exata agora; informe bairro e cidade ou chame no WhatsApp.'
          );
        }
        return null;
      } finally {
        if (calcId === latestCalcIdRef.current) {
          setCalculatingPrice(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      if (neighborhood.trim().length >= 2 || streetAddress.trim().length >= 4) {
        runAddressCalculation(streetAddress, neighborhood, city);
      } else {
        setAddressPrice(null);
      }
    }, 550);
    return () => clearTimeout(timer);
  }, [streetAddress, neighborhood, city, runAddressCalculation]);

  const handleCepChange = async (raw: string) => {
    const formatted = formatCepInput(raw);
    setCep(formatted);
    const digits = formatted.replace(/\D/g, '');
    if (digits.length === 8) {
      setLookingUpCep(true);
      setPriceHint('');
      const found = await lookupCep(digits);
      setLookingUpCep(false);
      if (found) {
        const nextStreet = found.streetAddress
          ? found.streetAddress
          : streetAddress;
        const nextNeighborhood = found.neighborhood || neighborhood;
        const nextCity = found.city || city;
        if (found.streetAddress) setStreetAddress(found.streetAddress);
        if (found.neighborhood) setNeighborhood(found.neighborhood);
        if (found.city) setCity(found.city);
        await runAddressCalculation(nextStreet, nextNeighborhood, nextCity);
      } else {
        setPriceHint(
          'CEP não encontrado automaticamente. Digite cidade e bairro abaixo.'
        );
      }
    }
  };

  const pricing = useMemo(
    () =>
      calculatePrices(
        addressPrice?.basePrice ?? neighborhood,
        giftOption,
        includeFireworks
      ),
    [addressPrice, neighborhood, giftOption, includeFireworks]
  );

  const selectedGiftLabel = useMemo(
    () => GIFT_OPTIONS.find((g) => g.value === giftOption)?.label ?? 'Champanhe',
    [giftOption]
  );

  const isStepCompleted = useCallback(
    (stepIdx: number): boolean => {
      if (stepIdx === 0) return Boolean(selectedDate && selectedTime);
      if (stepIdx === 1) {
        return Boolean(neighborhood.trim() || streetAddress.trim());
      }
      return false;
    },
    [selectedDate, selectedTime, neighborhood, streetAddress]
  );

  const scrollWizardToTop = useCallback(() => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        wizardTopRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    });
  }, []);

  const handleGoToStep = (targetStep: number) => {
    setStepError('');
    setCurrentStep(Math.max(0, Math.min(1, targetStep)));
    scrollWizardToTop();
  };

  const handleNextStep = () => {
    if (selectedDateBlockedReason) {
      setStepError(
        `Data indisponível: ${selectedDateBlockedReason} Escolha outra data.`
      );
      return;
    }
    if (!selectedTime) {
      setStepError('Escolha um horário disponível acima para avançar.');
      return;
    }
    const leadTimeError = getBookingLeadTimeError(selectedDate, selectedTime);
    if (leadTimeError) {
      setSelectedTime('');
      setStepError(leadTimeError);
      return;
    }
    setStepError('');
    setCurrentStep(1);
    scrollWizardToTop();
  };

  const handlePrevStep = () => {
    setStepError('');
    setCurrentStep(0);
    scrollWizardToTop();
  };

  const buildQuickWhatsappUrl = () => {
    const addressParts = [
      streetAddress.trim(),
      neighborhood.trim(),
      city.trim(),
    ].filter(Boolean);
    const addressLine =
      addressParts.length > 0
        ? `${addressParts.join(' - ')} (${propertyType})`
        : 'A informar no atendimento';

    const priceLine = addressPrice?.requiresWhatsappQuote
      ? 'Orçamento sob consulta no WhatsApp (região mais distante)'
      : addressPrice
        ? `${formatBRL(pricing.totalPrice)} (Sinal de ${formatBRL(RESERVATION_DEPOSIT_BRL)} via Pix para confirmar)`
        : 'A calcular pelo endereço';

    const text = [
      `Olá! Vim pelo site da Desperte Corações e quero continuar meu agendamento:`,
      `• Data e Horário: ${formatDatePtBr(selectedDate)}${selectedTime ? ` às ${selectedTime}` : ' (a combinar)'}`,
      `• Endereço: ${addressLine}`,
      cep.trim() ? `• CEP: ${cep.trim()}` : '',
      referencePoint.trim() ? `• Referência: ${referencePoint.trim()}` : '',
      `• Mimo escolhido: ${selectedGiftLabel}${includeFireworks ? ' + 3 Queimas de Fogos inclusas' : ' (sem fogos)'}`,
      `• Valor previsto: ${priceLine}`,
      `Podemos finalizar por aqui para escolher o tema, as 3 músicas e a mensagem?`,
    ]
      .filter(Boolean)
      .join('\n');

    return buildCompanyWhatsappUrl(text);
  };

  return (
    <main className="pb-20">
      {/* Hero Split */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-8 pt-5 sm:pt-10 pb-7 sm:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-1 sm:py-2">
            <div>
              <p className="text-xs sm:text-sm font-medium text-[#991B1B] mb-2 sm:mb-3">
                Carro de Mensagem ao Vivo · Recife, Olinda e Jaboatão dos Guararapes
              </p>
              <h1
                className="font-display font-semibold tracking-tight text-[#171412] leading-[1.08] mb-3 sm:mb-5"
                style={{
                  fontSize: 'clamp(1.75rem, 3.8vw, 3.35rem)',
                  textWrap: 'balance',
                }}
              >
                Mensagem ao Vivo Desperte Corações: marcante para quem recebe, inesquecível para quem presenteia.
              </h1>
              <p className="text-sm sm:text-lg text-[#575049] leading-relaxed max-w-xl mb-5 sm:mb-8">
                Veja os horários livres ao vivo, consulte o valor pelo seu endereço e continue direto no WhatsApp em menos de 1 minuto — sem precisar fazer cadastro.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
              <a
                href="#agendar"
                className="col-span-2 sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#991B1B] hover:bg-[#7F1D1D] rounded-xl sm:rounded-lg transition-colors whitespace-nowrap"
              >
                <Calendar className="w-4 h-4 sm:hidden" />
                Ver Horários e Valor
              </a>
              <a
                href={buildCompanyWhatsappUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:px-5 sm:py-3 text-xs sm:text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-xl sm:rounded-lg transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">WhatsApp</span>
                <span className="hidden sm:inline">Chamar no WhatsApp</span>
              </a>
              <a
                href="#instagram"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:px-5 sm:py-3 text-xs sm:text-sm font-medium text-[#171412] bg-white border border-[#E6E2DC] hover:border-[#CFC8BE] rounded-xl sm:rounded-lg transition-colors whitespace-nowrap"
              >
                <Video className="w-4 h-4 text-[#991B1B] shrink-0" />
                <span className="sm:hidden">Ver Vídeos</span>
                <span className="hidden sm:inline">Vídeos no @despertecoracoes</span>
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[240px] sm:min-h-[340px] max-h-[380px] sm:max-h-[540px] rounded-xl overflow-hidden border border-[#E6E2DC] bg-[#EDE9E2]">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMAGE}
                  alt="Carro de mensagem ao vivo Desperte Corações decorado com balões e faixa de Parabéns"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#F3EFE8] to-[#E6DFD5]">
                  <Heart className="w-10 h-10 text-[#991B1B] mb-3" />
                  <p className="font-display text-xl text-[#171412]">
                    Desperte Corações ao Vivo
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Mimos Section - Compact Icon Tiles */}
      <section
        id="mimos"
        className="max-w-[1280px] mx-auto px-4 sm:px-8 py-6 sm:py-8 border-t border-[#E6E2DC]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4 mb-4">
          <h2 className="font-display text-lg sm:text-2xl font-semibold text-[#171412] tracking-tight">
            Brindes e Fogos do Pacote
          </h2>
          <p className="text-xs sm:text-sm text-[#575049]">
            Toque para escolher o mimo que vai junto no resumo
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          <button
            type="button"
            onClick={() => setGiftOption('champanhe')}
            className={`p-3 sm:p-4 rounded-xl border text-left transition-colors flex items-center gap-3 ${
              giftOption === 'champanhe'
                ? 'bg-[#991B1B]/5 border-[#991B1B]'
                : 'bg-white border-[#E6E2DC] hover:border-[#CFC8BE]'
            }`}
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#991B1B]/10 text-[#991B1B] flex items-center justify-center shrink-0">
              <Wine className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#171412] truncate">
                Champanhe
              </p>
              <p className="text-[11px] sm:text-xs font-medium text-[#16A34A]">
                Incluso
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setGiftOption('chocolate')}
            className={`p-3 sm:p-4 rounded-xl border text-left transition-colors flex items-center gap-3 ${
              giftOption === 'chocolate'
                ? 'bg-[#991B1B]/5 border-[#991B1B]'
                : 'bg-white border-[#E6E2DC] hover:border-[#CFC8BE]'
            }`}
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#991B1B]/10 text-[#991B1B] flex items-center justify-center shrink-0">
              <Gift className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#171412] truncate">
                Chocolates
              </p>
              <p className="text-[11px] sm:text-xs font-medium text-[#16A34A]">
                Incluso
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setGiftOption('ambos')}
            className={`p-3 sm:p-4 rounded-xl border text-left transition-colors flex items-center gap-3 ${
              giftOption === 'ambos'
                ? 'bg-[#991B1B]/5 border-[#991B1B]'
                : 'bg-white border-[#E6E2DC] hover:border-[#CFC8BE]'
            }`}
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#991B1B]/10 text-[#991B1B] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#171412] truncate">
                Os Dois Mimos
              </p>
              <p className="text-[11px] sm:text-xs font-mono font-semibold text-[#991B1B]">
                + {formatBRL(40)}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setIncludeFireworks((v) => !v)}
            className={`p-3 sm:p-4 rounded-xl border text-left transition-colors flex items-center gap-3 ${
              includeFireworks
                ? 'bg-[#991B1B]/5 border-[#991B1B]'
                : 'bg-white border-[#E6E2DC] hover:border-[#CFC8BE]'
            }`}
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#991B1B]/10 text-[#991B1B] flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#171412] truncate">
                3 Fogos {includeFireworks ? 'Inclusos' : '(Sem fogos)'}
              </p>
              <p className="text-[11px] sm:text-xs text-[#575049] truncate">
                {includeFireworks ? '12x1, Chuva e Vulcão' : 'Toque para incluir'}
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* Fast 2-Step Booking + Direct WhatsApp */}
      <section
        id="agendar"
        className="max-w-[1280px] mx-auto px-4 sm:px-8 py-8 sm:py-12 border-t border-[#E6E2DC] scroll-mt-24 sm:scroll-mt-20"
      >
        <div className="mb-5 sm:mb-8">
          <h2 className="font-display text-xl sm:text-3xl font-semibold text-[#171412] tracking-tight">
            Consulte Horário e Valor em 2 Passos
          </h2>
          <p className="text-xs sm:text-base text-[#575049] mt-1">
            Escolha a data disponível, informe o endereço para ver o valor e finalize direto no WhatsApp — sem cadastro.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Lean 2-Step Card */}
          <div
            ref={wizardTopRef}
            className="lg:col-span-8 bg-white border border-[#E6E2DC] rounded-xl p-4 sm:p-8 flex flex-col justify-between scroll-mt-24 sm:scroll-mt-20"
          >
            {/* Compact 3-Part Journey Header: 01 Data e Horário -> 02 Endereço e Valor -> 03 WhatsApp */}
            <div className="mb-5 pb-4 border-b border-[#E6E2DC]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="font-mono text-xs font-semibold text-[#991B1B]">
                  Etapa {currentStep + 1} de {BOOKING_SLIDES.length} · Depois WhatsApp
                </span>
                <span className="text-[11px] sm:text-xs text-[#575049]">
                  Sem login nem cadastro
                </span>
              </div>

              <div className="w-full h-1.5 bg-[#F3F1ED] rounded-full overflow-hidden mb-3.5">
                <div
                  className="h-full bg-[#991B1B] transition-all duration-300"
                  style={{
                    width: currentStep === 0 ? '45%' : '85%',
                  }}
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                {BOOKING_SLIDES.map((slide) => {
                  const isActive = currentStep === slide.id;
                  const done = isStepCompleted(slide.id);
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => handleGoToStep(slide.id)}
                      className={`px-2 sm:px-3 py-2.5 rounded-lg border text-left transition-colors ${
                        isActive
                          ? 'bg-[#991B1B] border-[#991B1B] text-white'
                          : done
                            ? 'bg-[#16A34A]/5 border-[#16A34A]/35 text-[#171412] hover:border-[#16A34A]'
                            : 'bg-[#FAF9F7] border-[#E6E2DC] text-[#575049] hover:text-[#171412] hover:border-[#CFC8BE]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] sm:text-[11px] font-semibold">
                          {slide.code}
                        </span>
                        {done && !isActive && (
                          <Check className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] sm:text-xs font-semibold truncate mt-0.5">
                        {slide.shortLabel}
                      </p>
                    </button>
                  );
                })}

                <a
                  href={buildQuickWhatsappUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 sm:px-3 py-2.5 rounded-lg border border-[#16A34A]/40 bg-[#16A34A]/10 hover:bg-[#16A34A]/15 text-[#15803D] text-left transition-colors"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] sm:text-[11px] font-semibold">
                      03
                    </span>
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  </div>
                  <p className="text-[11px] sm:text-xs font-semibold truncate mt-0.5">
                    Ir ao WhatsApp
                  </p>
                </a>
              </div>
            </div>

            {/* Step 01: Date and Live Available Times */}
            {currentStep === 0 && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-[#991B1B]" />
                    <h3 className="text-lg font-semibold text-[#171412]">
                      01. Data e Horários Disponíveis
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadSlots(selectedDate)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#575049] hover:text-[#171412] py-1.5 px-2.5 rounded-md border border-[#E6E2DC] bg-[#FAF9F7]"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingSlots ? 'animate-spin' : ''}`}
                    />
                    Atualizar horários
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 mb-5">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="booking-date"
                      className="block text-xs font-medium text-[#575049] mb-1.5"
                    >
                      Selecione a data
                    </label>
                    <input
                      id="booking-date"
                      type="date"
                      value={selectedDate}
                      min={todayRecife}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>
                  <div className="sm:col-span-7 flex flex-col justify-end">
                    <span className="block text-xs font-medium text-[#575049] mb-1.5">
                      Atalhos rápidos
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {quickDates.map((q) => (
                        <button
                          key={q.date}
                          type="button"
                          onClick={() => setSelectedDate(q.date)}
                          className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                            q.blockedReason
                              ? 'bg-[#F3F1ED] text-[#9A9289] border-[#E6E2DC]'
                              : selectedDate === q.date
                                ? 'bg-[#171412] text-white border-[#171412]'
                                : 'bg-[#FAF9F7] text-[#575049] border-[#E6E2DC] hover:text-[#171412]'
                          }`}
                        >
                          {q.label}
                          {q.blockedReason ? ' (Fechado)' : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {selectedDateBlockedReason && (
                  <div className="mb-4 p-3.5 rounded-lg bg-[#991B1B]/5 border border-[#991B1B]/25 text-sm text-[#991B1B]">
                    <p className="font-semibold">Data bloqueada para agendamentos</p>
                    <p className="text-xs mt-0.5 text-[#575049]">
                      {selectedDateBlockedReason} Selecione outra data disponível no calendário acima.
                    </p>
                  </div>
                )}

                {!selectedDateBlockedReason && selectedDate === todayRecife && (
                  <div className="mb-4 p-3 rounded-lg bg-[#FAF9F7] border border-[#E6E2DC] text-xs text-[#575049] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span>
                      {availability &&
                      !availability.slots.some(
                        (s) =>
                          s.state === 'available' &&
                          getSlotCutoffReason(selectedDate, s.time, new Date(nowTick)) ===
                            null
                      ) ? (
                        <>
                          <strong className="text-[#171412]">
                            Horários de hoje encerrados:
                          </strong>{' '}
                          exigimos no mínimo 2h de antecedência. Selecione{' '}
                          <strong className="text-[#171412]">Amanhã</strong> ou
                          consulte encaixe no WhatsApp.
                        </>
                      ) : (
                        <>
                          <strong className="text-[#171412]">
                            Prazo mínimo de 2 horas de antecedência
                          </strong>{' '}
                          para agendamentos hoje.
                        </>
                      )}
                    </span>
                    <a
                      href={buildCompanyWhatsappUrl(
                        'Olá! Gostaria de consultar se há encaixe para homenagem hoje com menos de 2 horas de antecedência.'
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#16A34A] hover:underline whitespace-nowrap shrink-0"
                    >
                      Consultar encaixe no WhatsApp
                    </a>
                  </div>
                )}

                {slotsError && (
                  <p className="text-sm text-[#DC2626] mb-3">{slotsError}</p>
                )}

                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                  {availability?.slots.map((slot) => {
                    const cutoffReason =
                      slot.state === 'available'
                        ? getSlotCutoffReason(
                            selectedDate,
                            slot.time,
                            new Date(nowTick)
                          )
                        : null;
                    const isAvailable =
                      slot.state === 'available' && cutoffReason === null;
                    const isSelected = selectedTime === slot.time && isAvailable;
                    return (
                      <button
                        key={slot.time}
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => {
                          setSelectedTime(slot.time);
                          setStepError('');
                        }}
                        className={`p-3 rounded-lg border text-left transition-colors ${
                          !isAvailable
                            ? 'bg-[#F3F1ED] border-[#E6E2DC] text-[#9A9289] cursor-not-allowed'
                            : isSelected
                              ? 'bg-[#991B1B] border-[#991B1B] text-white'
                              : 'bg-[#FAF9F7] border-[#E6E2DC] text-[#171412] hover:border-[#991B1B]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-sm font-semibold tabular-nums">
                            {slot.time}
                          </span>
                          <Clock className="w-3.5 h-3.5 opacity-70" />
                        </div>
                        <p
                          className={`text-[11px] mt-1 ${
                            isSelected
                              ? 'text-white/90'
                              : isAvailable
                                ? 'text-[#16A34A] font-medium'
                                : 'text-[#9A9289]'
                          }`}
                        >
                          {isAvailable
                            ? 'Disponível'
                            : slot.state === 'booked'
                              ? 'Reservado'
                              : cutoffReason === 'past'
                                ? 'Encerrado'
                                : cutoffReason === 'lead_time'
                                  ? 'Mín. 2h antes'
                                  : 'Indisponível'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step 02: Address & Automatic Distance Pricing */}
            {currentStep === 1 && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-[#991B1B]" />
                    <h3 className="text-lg font-semibold text-[#171412]">
                      02. Endereço da Homenagem (Valor na Hora)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      runAddressCalculation(streetAddress, neighborhood, city)
                    }
                    disabled={calculatingPrice}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#991B1B] hover:text-[#7F1D1D] py-1.5 px-3 rounded-lg border border-[#E6E2DC] bg-[#FAF9F7] disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${calculatingPrice ? 'animate-spin' : ''}`}
                    />
                    {calculatingPrice ? 'Calculando...' : 'Calcular Valor'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                  <div className="sm:col-span-4">
                    <label
                      htmlFor="cep-input"
                      className="block text-xs font-medium text-[#575049] mb-1.5"
                    >
                      CEP (opcional — preenche na hora)
                    </label>
                    <input
                      id="cep-input"
                      type="text"
                      inputMode="numeric"
                      value={cep}
                      onChange={(e) => handleCepChange(e.target.value)}
                      placeholder="Ex: 51190-040"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B] font-mono"
                    />
                    {lookingUpCep && (
                      <p className="text-[11px] text-[#575049] mt-1">
                        Buscando CEP...
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-4">
                    <label
                      htmlFor="city-input"
                      className="block text-xs font-medium text-[#575049] mb-1.5"
                    >
                      Cidade
                    </label>
                    <input
                      id="city-input"
                      type="text"
                      list="cities-list"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Ex: Recife ou Olinda"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                    />
                    <datalist id="cities-list">
                      {SUGGESTED_CITIES.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>

                  <div className="sm:col-span-4">
                    <label
                      htmlFor="neighborhood"
                      className="block text-xs font-medium text-[#575049] mb-1.5"
                    >
                      Bairro
                    </label>
                    <input
                      id="neighborhood"
                      type="text"
                      list="neighborhoods-list"
                      value={neighborhood}
                      onChange={(e) => setNeighborhood(e.target.value)}
                      placeholder="Ex: Boa Viagem, Bairro Novo..."
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                    />
                    <datalist id="neighborhoods-list">
                      {SUGGESTED_NEIGHBORHOODS.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                  </div>

                  <div className="sm:col-span-8">
                    <label
                      htmlFor="street-address"
                      className="block text-xs font-medium text-[#575049] mb-1.5"
                    >
                      Rua, Avenida e Número (opcional)
                    </label>
                    <input
                      id="street-address"
                      type="text"
                      value={streetAddress}
                      onChange={(e) => setStreetAddress(e.target.value)}
                      placeholder="Ex: Rua Rio Amazonas, 120"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label
                      htmlFor="property-type"
                      className="block text-xs font-medium text-[#575049] mb-1.5"
                    >
                      Tipo de local
                    </label>
                    <select
                      id="property-type"
                      value={propertyType}
                      onChange={(e) =>
                        setPropertyType(e.target.value as PropertyType)
                      }
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                    >
                      <option value="Casa">Casa</option>
                      <option value="Prédio">Prédio / Condomínio</option>
                      <option value="Comércio">Comércio / Empresa</option>
                    </select>
                  </div>

                  <div className="sm:col-span-12">
                    <label
                      htmlFor="reference-point"
                      className="block text-xs font-medium text-[#575049] mb-1.5"
                    >
                      Ponto de referência (opcional)
                    </label>
                    <input
                      id="reference-point"
                      type="text"
                      value={referencePoint}
                      onChange={(e) => setReferencePoint(e.target.value)}
                      placeholder="Ex: Próximo ao mercado, portão branco, esquina da padaria..."
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>

                  <div className="sm:col-span-12">
                    {calculatingPrice ? (
                      <div className="p-3.5 rounded-lg bg-[#FAF9F7] border border-[#E6E2DC] text-xs text-[#575049]">
                        Analisando rota, relevo e calculando automaticamente o valor para o endereço...
                      </div>
                    ) : addressPrice?.requiresWhatsappQuote ? (
                      <div className="p-4 rounded-lg bg-[#16A34A]/5 border border-[#16A34A]/30 text-xs space-y-1">
                        <p className="text-[#171412] font-semibold">
                          Região fora de Recife, Olinda e Jaboatão dos Guararapes
                        </p>
                        <p className="text-[#575049]">
                          Também realizamos homenagens em lugares mais distantes! Para{' '}
                          <strong className="text-[#171412]">
                            {addressPrice.resolvedCity || city || 'essa localidade'}
                          </strong>
                          , clique em <strong className="text-[#16A34A]">Continuar no WhatsApp</strong> abaixo para combinar o deslocamento na hora.
                        </p>
                      </div>
                    ) : addressPrice ? (
                      <div className="p-4 rounded-lg bg-[#16A34A]/5 border border-[#16A34A]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5">
                          <p className="text-[#171412] font-medium">
                            Endereço localizado:{' '}
                            <strong className="font-semibold">
                              {addressPrice.resolvedNeighborhood}
                              {addressPrice.resolvedCity
                                ? ` (${addressPrice.resolvedCity})`
                                : ''}
                            </strong>
                            {addressPrice.distanceKm !== null
                              ? ` · Trajeto estimado ~${addressPrice.distanceKm} km`
                              : ''}
                          </p>
                          {addressPrice.terrainAdjustment > 0 && (
                            <p className="text-[#575049]">
                              Calculado considerando distância, relevo e condição de acesso do local.
                            </p>
                          )}
                        </div>
                        <span className="font-mono text-base font-semibold text-[#16A34A] tabular-nums">
                          Pacote: {formatBRL(addressPrice.basePrice)}
                        </span>
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-lg bg-[#FAF9F7] border border-[#E6E2DC] text-xs text-[#575049]">
                        {priceHint ||
                          'Informe o CEP ou o bairro para calcular o valor automaticamente em Recife, Olinda e Jaboatão. Se preferir, continue direto no WhatsApp.'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Step Navigation Footer */}
            <div className="mt-7 pt-5 border-t border-[#E6E2DC] space-y-3">
              {stepError && (
                <p className="text-sm text-[#DC2626] bg-[#DC2626]/5 border border-[#DC2626]/20 rounded-lg px-3.5 py-2.5">
                  {stepError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                {currentStep === 0 ? (
                  <>
                    <a
                      href={buildQuickWhatsappUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16A34A] hover:underline"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Prefere falar direto no WhatsApp?
                    </a>
                    <button
                      type="button"
                      onClick={handleNextStep}
                      className="inline-flex items-center gap-1.5 px-5 py-3 text-sm font-semibold text-white bg-[#991B1B] hover:bg-[#7F1D1D] rounded-lg transition-colors ml-auto"
                    >
                      Ver Valor pelo Endereço
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handlePrevStep}
                      className="inline-flex items-center gap-1.5 px-4 py-3 text-sm font-medium text-[#171412] bg-[#FAF9F7] hover:bg-[#F3EFE8] border border-[#E6E2DC] rounded-lg transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      Voltar ao Horário
                    </button>
                    <a
                      href={buildQuickWhatsappUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors ml-auto w-full sm:w-auto"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Continuar no WhatsApp
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Lean Summary Sidebar */}
          <aside
            id="booking-summary"
            className="lg:col-span-4 lg:sticky lg:top-24 bg-white border border-[#E6E2DC] rounded-xl p-6 scroll-mt-24 sm:scroll-mt-20"
          >
            <h3 className="font-display text-xl font-semibold text-[#171412] mb-4">
              Resumo Rápido
            </h3>

            <div className="space-y-3 text-sm pb-5 border-b border-[#E6E2DC]">
              <div className="flex justify-between gap-2">
                <span className="text-[#575049]">Data e Horário</span>
                <span className="font-mono font-medium text-[#171412] tabular-nums text-right">
                  {formatDatePtBr(selectedDate)} · {selectedTime || 'A escolher'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#575049]">Local</span>
                <span className="font-medium text-[#171412] text-right">
                  {neighborhood.trim()
                    ? `${neighborhood.trim()}${city.trim() ? ` — ${city.trim()}` : ''}`
                    : 'A informar'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#575049]">Mimo</span>
                <span className="font-medium text-[#171412] text-right">
                  {selectedGiftLabel}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#575049]">3 Queimas de Fogos</span>
                <span className="font-mono text-xs font-semibold text-[#16A34A]">
                  {includeFireworks ? 'Incluso' : 'Sem fogos'}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 text-sm py-5 border-b border-[#E6E2DC]">
              <div className="flex justify-between gap-2">
                <span className="text-[#575049]">Pacote para o endereço</span>
                <span className="font-mono text-[#171412] tabular-nums text-right">
                  {addressPrice?.requiresWhatsappQuote
                    ? 'Orçamento no Zap'
                    : addressPrice
                      ? formatBRL(pricing.basePrice)
                      : calculatingPrice
                        ? 'Calculando...'
                        : 'Informe o bairro'}
                </span>
              </div>
              {pricing.extrasPrice > 0 && (
                <div className="flex justify-between">
                  <span className="text-[#575049]">Segundo mimo</span>
                  <span className="font-mono text-[#171412] tabular-nums">
                    + {formatBRL(pricing.extrasPrice)}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-2 border-t border-[#E6E2DC]">
                <span className="font-semibold text-[#171412]">Total previsto</span>
                <span className="font-mono text-xl sm:text-2xl font-semibold text-[#991B1B] tabular-nums text-right">
                  {addressPrice?.requiresWhatsappQuote
                    ? 'Combinar no Zap'
                    : addressPrice
                      ? formatBRL(pricing.totalPrice)
                      : 'Informe o bairro'}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs text-[#575049]">
                <span>Sinal para confirmar (Pix)</span>
                <span className="font-mono font-semibold text-[#171412] tabular-nums">
                  {formatBRL(RESERVATION_DEPOSIT_BRL)}
                </span>
              </div>
            </div>

            <a
              href={buildQuickWhatsappUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              {addressPrice?.requiresWhatsappQuote
                ? 'Pedir Orçamento no WhatsApp'
                : 'Continuar no WhatsApp'}
            </a>

            <p className="mt-3 text-xs text-[#575049] leading-relaxed text-center">
              No WhatsApp você define com nossa equipe o tema, as 3 músicas, a mensagem e confirma a reserva com rapidez.
            </p>
          </aside>
        </div>
      </section>

      {/* Instagram @despertecoracoes Video Cuts Showcase */}
      <section
        id="instagram"
        className="max-w-[1280px] mx-auto px-4 sm:px-8 py-12 border-t border-[#E6E2DC]"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-medium text-[#991B1B] mb-1.5">
              Vídeos Reais · @despertecoracoes
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#171412] tracking-tight">
              Cortes de Homenagens Reais ao Vivo
            </h2>
            <p className="text-sm sm:text-base text-[#575049] mt-1">
              Assista aqui no site momentos reais de emoção, declarações, aniversários e reconciliações em Recife e Região Metropolitana.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href="https://www.instagram.com/despertecoracoes/reels/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#991B1B] hover:bg-[#7F1D1D] rounded-lg transition-colors whitespace-nowrap"
            >
              <Video className="w-4 h-4" />
              Ver Mais no @despertecoracoes
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href={buildCompanyWhatsappUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              Falar no WhatsApp
            </a>
          </div>
        </div>

        {/* 5 Cortes de Vídeos Reais em Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {HIGHLIGHT_VIDEO_CUTS.map((clip) => (
            <article
              key={clip.id}
              className="bg-white border border-[#E6E2DC] rounded-xl overflow-hidden flex flex-col"
            >
              <div className="aspect-[9/16] bg-[#171412] relative overflow-hidden">
                <video
                  controls
                  playsInline
                  preload="metadata"
                  poster={clip.posterSrc}
                  className="w-full h-full object-cover"
                >
                  <source src={clip.videoSrc} type="video/mp4" />
                  Seu navegador não suporta reprodução de vídeo.
                </video>
              </div>
              <div className="p-3.5 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-[11px] font-medium text-[#991B1B]">
                    {clip.occasion}
                  </p>
                  <h3 className="text-sm font-semibold text-[#171412] mt-0.5 leading-snug">
                    {clip.title}
                  </h3>
                </div>
                <a
                  href="https://www.instagram.com/despertecoracoes/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-[#575049] hover:text-[#171412]"
                >
                  @despertecoracoes
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </article>
          ))}
        </div>

        {instagramPosts.length > 0 && (
          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
            {instagramPosts.map((post) => {
              const embedUrl = toInstagramEmbedUrl(post.instagramUrl);
              return (
                <div
                  key={post.id}
                  className="bg-white border border-[#E6E2DC] rounded-xl overflow-hidden flex flex-col"
                >
                  <div className="p-4 border-b border-[#E6E2DC]">
                    <p className="text-xs text-[#575049]">
                      {post.occasion || 'Homenagem ao Vivo'}
                      {post.viewsLabel ? ` · ${post.viewsLabel}` : ''}
                    </p>
                    <h3 className="text-sm font-semibold text-[#171412] mt-0.5 truncate">
                      {post.title}
                    </h3>
                  </div>

                  {embedUrl ? (
                    <div className="w-full aspect-[3/4] bg-[#FAF9F7]">
                      <iframe
                        src={embedUrl}
                        title={post.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full border-0"
                        allow="autoplay; clipboard-write; encrypted-media; picture-in-picture"
                      />
                    </div>
                  ) : null}

                  <div className="p-3.5 bg-[#FAF9F7] border-t border-[#E6E2DC] mt-auto">
                    <a
                      href={post.instagramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#991B1B] hover:underline"
                    >
                      Assistir no Instagram @despertecoracoes
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* How it works */}
      <section
        id="como-funciona"
        className="max-w-[1280px] mx-auto px-4 sm:px-8 py-12 border-t border-[#E6E2DC]"
      >
        <h2 className="font-display text-2xl font-semibold text-[#171412] mb-6">
          Como Funciona no Dia da Homenagem
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-[#E6E2DC] rounded-xl p-6">
            <p className="text-xs font-mono text-[#991B1B] mb-2">Etapa 01</p>
            <h3 className="font-semibold text-base text-[#171412] mb-2">
              Horário, Valor e WhatsApp
            </h3>
            <p className="text-sm text-[#575049] leading-relaxed">
              Você escolhe o horário livre e consulta o valor pelo endereço aqui no site, e finaliza no WhatsApp definindo o tema, as 3 músicas e a mensagem com nossa equipe.
            </p>
          </div>
          <div className="bg-white border border-[#E6E2DC] rounded-xl p-6">
            <p className="text-xs font-mono text-[#991B1B] mb-2">Etapa 02</p>
            <h3 className="font-semibold text-base text-[#171412] mb-2">
              Chegada Discreta ao Local
            </h3>
            <p className="text-sm text-[#575049] leading-relaxed">
              Avisamos pelo WhatsApp minutos antes de estacionar no endereço informado para que você possa chamar o(a) homenageado(a) para a janela ou portaria.
            </p>
          </div>
          <div className="bg-white border border-[#E6E2DC] rounded-xl p-6">
            <p className="text-xs font-mono text-[#991B1B] mb-2">Etapa 03</p>
            <h3 className="font-semibold text-base text-[#171412] mb-2">
              Apresentação ao Vivo e Entrega
            </h3>
            <p className="text-sm text-[#575049] leading-relaxed">
              Realizamos a locução ao vivo intercalada com as 3 músicas, acionamos os fogos (se escolhidos) e entregamos o champanhe ou chocolate em mãos.
            </p>
          </div>
        </div>
      </section>

      {/* Dúvidas Frequentes */}
      <section
        id="duvidas"
        className="max-w-[1280px] mx-auto px-4 sm:px-8 py-12 border-t border-[#E6E2DC]"
      >
        <div className="mb-6">
          <p className="text-xs font-medium text-[#991B1B] mb-1">
            Tire suas dúvidas
          </p>
          <h2 className="font-display text-2xl font-semibold text-[#171412]">
            Perguntas Frequentes
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div
                key={item.question}
                className="bg-white border border-[#E6E2DC] rounded-xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left text-sm font-semibold text-[#171412] hover:bg-[#FAF9F7] transition-colors"
                >
                  <span>{item.question}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#575049] shrink-0 transition-transform ${
                      isOpen ? 'rotate-180 text-[#991B1B]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="px-5 pb-4 text-sm text-[#575049] leading-relaxed border-t border-[#F3F1ED] pt-3">
                    {item.answer}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <footer className="max-w-[1280px] mx-auto px-4 sm:px-8 pt-10 pb-6 border-t border-[#E6E2DC] text-xs text-[#575049]">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pb-6 border-b border-[#E6E2DC]">
          <div>
            <p className="font-display text-base font-semibold text-[#171412]">
              Desperte Corações
            </p>
            <p className="mt-1.5 leading-relaxed">
              Carro de Mensagem ao Vivo em Recife, Olinda e Jaboatão dos Guararapes. Para regiões mais distantes, fazemos orçamento direto pelo WhatsApp.
            </p>
          </div>

          <div>
            <p className="font-semibold text-[#171412] mb-1.5 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#991B1B]" />
              Endereço da Empresa
            </p>
            <p className="leading-relaxed text-[#36312C]">{COMPANY_ADDRESS}</p>
          </div>

          <div>
            <p className="font-semibold text-[#171412] mb-1.5 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#991B1B]" />
              Contatos e Atendimento
            </p>
            <div className="space-y-1.5">
              <p>
                WhatsApp:{' '}
                <a
                  href={buildCompanyWhatsappUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono font-semibold text-[#16A34A] hover:underline"
                >
                  {COMPANY_WHATSAPP_DISPLAY}
                </a>
              </p>
              <p>
                Instagram:{' '}
                <a
                  href="https://www.instagram.com/despertecoracoes/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#171412] hover:underline"
                >
                  @despertecoracoes
                </a>
              </p>
            </div>
          </div>
        </div>

        <div className="pt-5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© {new Date().getFullYear()} Desperte Corações · Todos os direitos reservados</p>
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="hover:text-[#171412] underline underline-offset-4"
          >
            Privacidade e Segurança (LGPD)
          </button>
        </div>
      </footer>

      {/* Botão flutuante compacto de Atendimento no WhatsApp */}
      <a
        href={buildCompanyWhatsappUrl()}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Atendimento no WhatsApp Desperte Corações"
        className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 inline-flex items-center gap-2 p-3 sm:px-4 sm:py-3 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-xl shadow-lg transition-colors"
      >
        <MessageCircle className="w-5 h-5 sm:w-4 sm:h-4 shrink-0" />
        <span className="hidden sm:inline">Atendimento WhatsApp</span>
      </a>

      <PrivacyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </main>
  );
};
