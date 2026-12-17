import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Car, Flame, Info, RotateCcw } from 'lucide-react';
import { formatBRL } from '../constants/pricing';

type TaxRegime = 'mei' | 'simples' | 'custom';

interface PricingInputs {
  driverPerEvent: number;
  announcerPerEvent: number;
  chocolateCost: number;
  champagneCost: number;
  packagingDecorCost: number;
  balloonsSoundDecorCost: number;
  fw12x1BoxPrice: number;
  fw12x1BoxUnits: number;
  fwSparklerBoxPrice: number;
  fwSparklerBoxUnits: number;
  fwVolcanoBoxPrice: number;
  fwVolcanoBoxUnits: number;
  carKmPerLiter: number;
  fuelPricePerLiter: number;
  sampleOneWayKm: number;
  monthlyEvents: number;
  taxRegime: TaxRegime;
  meiMonthlyDas: number;
  variableTaxPercent: number;
  cardFeePercent: number;
  targetMarkupPercent: number;
  maintenanceReservePercent: number;
}

const STORAGE_KEY = 'desperte_admin_pricing_calc_v3';

const DEFAULT_INPUTS: PricingInputs = {
  driverPerEvent: 45,
  announcerPerEvent: 50,
  chocolateCost: 15,
  champagneCost: 30,
  packagingDecorCost: 2,
  balloonsSoundDecorCost: 0,
  fw12x1BoxPrice: 28,
  fw12x1BoxUnits: 6,
  fwSparklerBoxPrice: 18,
  fwSparklerBoxUnits: 10,
  fwVolcanoBoxPrice: 15,
  fwVolcanoBoxUnits: 6,
  carKmPerLiter: 6,
  fuelPricePerLiter: 6.79,
  sampleOneWayKm: 7.8,
  monthlyEvents: 20,
  taxRegime: 'mei',
  meiMonthlyDas: 82,
  variableTaxPercent: 6,
  cardFeePercent: 0,
  targetMarkupPercent: 100,
  maintenanceReservePercent: 20,
};

const ZONE_BENCHMARKS = [
  { id: 'ipsep', label: 'Ipsep', approxKm: 1.5, currentPrice: 290 },
  {
    id: 'ibura-baixo',
    label: 'Ibura de Baixo / Imbiribeira / Areias',
    approxKm: 4.8,
    currentPrice: 310,
  },
  {
    id: 'recife-centro-sul',
    label: 'Boa Viagem / São José / Afogados / Pina',
    approxKm: 7.8,
    currentPrice: 320,
  },
  {
    id: 'recife-norte-oeste',
    label: 'Madalena / Torre / Graças / Espinheiro',
    approxKm: 9.2,
    currentPrice: 330,
  },
  {
    id: 'ur11-cohab-piedade',
    label: 'UR-11 / Cohab / Piedade / Casa Amarela',
    approxKm: 10.5,
    currentPrice: 330,
  },
  {
    id: 'varzea-candeias',
    label: 'Várzea / Caxangá / Candeias / Barra de Jangada',
    approxKm: 13.8,
    currentPrice: 350,
  },
  {
    id: 'olinda-rmr',
    label: 'Olinda (Bairro Novo / Casa Caiada / Rio Doce)',
    approxKm: 20.0,
    currentPrice: 380,
  },
];

function loadSavedInputs(): PricingInputs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_INPUTS;
    const parsed = JSON.parse(raw) as Partial<PricingInputs>;
    return { ...DEFAULT_INPUTS, ...parsed };
  } catch {
    return DEFAULT_INPUTS;
  }
}

function roundUpToTen(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.ceil(value / 10) * 10;
}

export const AdminPricingCalculator: React.FC = () => {
  const [inputs, setInputs] = useState<PricingInputs>(() => loadSavedInputs());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs));
    } catch {
      // ignore storage errors
    }
  }, [inputs]);

  const updateNumber = (field: keyof PricingInputs, raw: string) => {
    const normalized = raw.replace(',', '.');
    const num = Number(normalized);
    setInputs((prev) => ({
      ...prev,
      [field]: Number.isFinite(num) && num >= 0 ? num : 0,
    }));
  };

  const handleRegimeChange = (regime: TaxRegime) => {
    setInputs((prev) => ({
      ...prev,
      taxRegime: regime,
      variableTaxPercent:
        regime === 'mei' ? 0 : regime === 'simples' ? 6 : prev.variableTaxPercent || 10,
    }));
  };

  const calc = useMemo(() => {
    const safeEvents = Math.max(1, Math.round(inputs.monthlyEvents || 1));
    const safeKmPerLiter = Math.max(1, inputs.carKmPerLiter || 6);

    const fw12x1Unit =
      inputs.fw12x1BoxUnits > 0 ? inputs.fw12x1BoxPrice / inputs.fw12x1BoxUnits : 0;
    const fwSparklerUnit =
      inputs.fwSparklerBoxUnits > 0
        ? inputs.fwSparklerBoxPrice / inputs.fwSparklerBoxUnits
        : 0;
    const fwVolcanoUnit =
      inputs.fwVolcanoBoxUnits > 0
        ? inputs.fwVolcanoBoxPrice / inputs.fwVolcanoBoxUnits
        : 0;
    const totalFireworksUnit = fw12x1Unit + fwSparklerUnit + fwVolcanoUnit;

    // Pacote base inclui 1 mimo (Champanhe ou Chocolate).
    // Usamos o maior custo (Champanhe R$ 30) para nunca ficar no prejuízo.
    const includedGiftMax = Math.max(inputs.chocolateCost, inputs.champagneCost);
    const giftSavingsIfChocolate = Math.max(
      0,
      inputs.champagneCost - inputs.chocolateCost
    );

    const teamCost = inputs.driverPerEvent + inputs.announcerPerEvent;
    const suppliesCost =
      includedGiftMax +
      inputs.packagingDecorCost +
      inputs.balloonsSoundDecorCost +
      totalFireworksUnit;
    const meiPerEvent =
      inputs.taxRegime === 'mei' ? inputs.meiMonthlyDas / safeEvents : 0;

    const fixedEventCostWithoutFuel = teamCost + suppliesCost + meiPerEvent;

    const fuelCostPerKmDriven = inputs.fuelPricePerLiter / safeKmPerLiter;
    const fuelCostPerOneWayKm = fuelCostPerKmDriven * 2; // ida e volta

    const effectiveTaxPct =
      inputs.taxRegime === 'mei'
        ? 0
        : Math.min(50, Math.max(0, inputs.variableTaxPercent));
    const effectiveFeePct = Math.min(30, Math.max(0, inputs.cardFeePercent));
    const pctRate = (effectiveTaxPct + effectiveFeePct) / 100;
    const denominator = Math.max(0.2, 1 - pctRate);

    const markupFactor = 1 + Math.max(0, inputs.targetMarkupPercent) / 100;
    const reserveRatio = Math.min(80, Math.max(0, inputs.maintenanceReservePercent)) / 100;

    const computeForDistance = (oneWayKm: number, currentPrice?: number) => {
      const roundTripKm = oneWayKm * 2;
      const fuelCost = roundTripKm * fuelCostPerKmDriven;
      const totalCost = fixedEventCostWithoutFuel + fuelCost;

      const rawSuggestedPrice = (totalCost * markupFactor) / denominator;
      const suggestedPrice = roundUpToTen(rawSuggestedPrice);
      const taxAndFeeSuggested = suggestedPrice * pctRate;
      const totalProfitSuggested = suggestedPrice - totalCost - taxAndFeeSuggested;
      const maintenanceReserveSuggested = Math.max(
        0,
        totalProfitSuggested * reserveRatio
      );
      const pocketNetSuggested = totalProfitSuggested - maintenanceReserveSuggested;

      const refCurrent = currentPrice ?? 290;
      const taxAndFeeCurrent = refCurrent * pctRate;
      const totalProfitCurrent = refCurrent - totalCost - taxAndFeeCurrent;
      const maintenanceReserveCurrent = Math.max(
        0,
        totalProfitCurrent * reserveRatio
      );
      const pocketNetCurrent = totalProfitCurrent - maintenanceReserveCurrent;

      return {
        oneWayKm,
        roundTripKm,
        fuelCost,
        totalCost,
        suggestedPrice,
        taxAndFeeSuggested,
        totalProfitSuggested,
        maintenanceReserveSuggested,
        pocketNetSuggested,
        totalProfitCurrent,
        maintenanceReserveCurrent,
        pocketNetCurrent,
      };
    };

    const sample = computeForDistance(inputs.sampleOneWayKm, 320);
    const zones = ZONE_BENCHMARKS.map((z) => ({
      ...z,
      ...computeForDistance(z.approxKm, z.currentPrice),
    }));

    // Custo do 2º mimo (quando o cliente pede Champanhe + Chocolate juntos)
    const secondGiftBaseCost =
      Math.min(inputs.chocolateCost, inputs.champagneCost) +
      inputs.packagingDecorCost;
    const suggestedSecondGiftExtra = Math.max(
      30,
      roundUpToTen((secondGiftBaseCost * markupFactor) / denominator)
    );

    const avgPocketPerEvent =
      zones.reduce((sum, z) => sum + z.pocketNetSuggested, 0) / zones.length;
    const avgMaintenancePerEvent =
      zones.reduce((sum, z) => sum + z.maintenanceReserveSuggested, 0) / zones.length;

    return {
      safeEvents,
      fw12x1Unit,
      fwSparklerUnit,
      fwVolcanoUnit,
      totalFireworksUnit,
      includedGiftMax,
      giftSavingsIfChocolate,
      teamCost,
      suppliesCost,
      meiPerEvent,
      fixedEventCostWithoutFuel,
      fuelCostPerKmDriven,
      fuelCostPerOneWayKm,
      effectiveTaxPct,
      effectiveFeePct,
      sample,
      zones,
      secondGiftBaseCost,
      suggestedSecondGiftExtra,
      monthlyPocketEstimate: avgPocketPerEvent * safeEvents,
      monthlyMaintenanceEstimate: avgMaintenancePerEvent * safeEvents,
    };
  }, [inputs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#171412]">
            Custos Reais, Novo Imposto (2026) & Novo Preço
          </h2>
          <p className="text-sm text-[#575049] mt-0.5">
            Visível apenas no Painel Admin. Já preenchido com seus valores reais de equipe, mimos, fogos e gasolina (6 km/L a R$ 6,79).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setInputs(DEFAULT_INPUTS)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#575049] hover:text-[#171412] bg-white border border-[#E6E2DC] rounded-lg transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Restaurar Meus Custos
        </button>
      </div>

      {/* Informativo da Reforma Tributária 2026-2027 */}
      <div className="bg-white border border-[#E6E2DC] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-[#991B1B] shrink-0" />
          <h3 className="text-base font-semibold text-[#171412]">
            Novo Imposto do Governo (Reforma Tributária — IBS e CBS) em 2026 e 2027
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs sm:text-sm text-[#36312C] leading-relaxed">
          <div className="p-4 rounded-lg bg-[#FAF9F7] border border-[#E6E2DC] space-y-1.5">
            <p className="font-semibold text-[#171412]">
              01. MEI e Simples em 2026 (Sem aumento)
            </p>
            <p>
              Pela Lei Complementar nº 214/2025, <strong>MEI e Simples Nacional ficaram de fora</strong> das alíquotas-teste (0,9% CBS + 0,1% IBS) em 2026. Você continua pagando apenas o DAS normal.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#FAF9F7] border border-[#E6E2DC] space-y-1.5">
            <p className="font-semibold text-[#171412]">
              02. A partir de 2027
            </p>
            <p>
              O DAS único segue valendo. Como seus clientes são pessoas físicas, continuar no <strong>MEI (até R$ 81 mil/ano)</strong> ou <strong>Simples Anexo III (a partir de 6%)</strong> continua sendo a opção mais barata.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#FAF9F7] border border-[#E6E2DC] space-y-1.5">
            <p className="font-semibold text-[#171412]">
              03. Reserva de 20% do lucro para o carro
            </p>
            <p>
              Com <strong>{inputs.targetMarkupPercent}% de lucro sobre o custo</strong> e separando <strong>{inputs.maintenanceReservePercent}% desse lucro</strong> por evento, você acumula cerca de{' '}
              <strong className="font-mono text-[#171412]">
                {formatBRL(calc.monthlyMaintenanceEstimate)}/mês
              </strong>{' '}
              só para manutenção do carro e som ({calc.safeEvents} eventos/mês).
            </p>
          </div>
        </div>
      </div>

      {/* Tabela Principal de Novos Preços Sugeridos por Região */}
      <div className="bg-white border border-[#E6E2DC] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xl font-semibold text-[#171412]">
              Tabela de Novo Preço Sugerido por Região
            </h3>
            <p className="text-xs text-[#575049] mt-0.5">
              Baseada em Champanhe ({formatBRL(inputs.champagneCost)}), Equipe ({formatBRL(calc.teamCost)}), Fogos ({formatBRL(calc.totalFireworksUnit)}), Embalagem ({formatBRL(inputs.packagingDecorCost)}), Gasolina ida+volta ({formatBRL(calc.fuelCostPerOneWayKm)}/km) e {inputs.targetMarkupPercent}% de lucro.
            </p>
          </div>
          <div className="text-xs font-mono text-[#16A34A] font-semibold">
            Se cliente pedir Chocolate: +{formatBRL(calc.giftSavingsIfChocolate)} de lucro extra
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#E6E2DC] text-[11px] text-[#575049]">
                <th className="py-2.5 pr-3 font-semibold">Região (saindo do Ipsep)</th>
                <th className="py-2.5 px-2 font-semibold text-right whitespace-nowrap">
                  Ida/Volta
                </th>
                <th className="py-2.5 px-2 font-semibold text-right whitespace-nowrap">
                  Gasolina
                </th>
                <th className="py-2.5 px-2 font-semibold text-right whitespace-nowrap">
                  Custo Total
                </th>
                <th className="py-2.5 px-2 font-semibold text-right whitespace-nowrap">
                  No Site
                </th>
                <th className="py-2.5 px-2 font-semibold text-right whitespace-nowrap text-[#991B1B]">
                  Sugerido
                </th>
                <th className="py-2.5 px-2 font-semibold text-right whitespace-nowrap">
                  Manut. ({inputs.maintenanceReservePercent}%)
                </th>
                <th className="py-2.5 pl-2 font-semibold text-right whitespace-nowrap text-[#16A34A]">
                  Lucro Bolso
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F1ED] font-mono tabular-nums">
              {calc.zones.map((z) => (
                <tr key={z.id} className="hover:bg-[#FAF9F7]">
                  <td className="py-2.5 pr-3 font-sans font-medium text-[#171412]">
                    {z.label}
                  </td>
                  <td className="py-2.5 px-2 text-right text-[#575049]">
                    {z.roundTripKm.toFixed(1)} km
                  </td>
                  <td className="py-2.5 px-2 text-right text-[#575049]">
                    {formatBRL(z.fuelCost)}
                  </td>
                  <td className="py-2.5 px-2 text-right text-[#171412]">
                    {formatBRL(z.totalCost)}
                  </td>
                  <td className="py-2.5 px-2 text-right text-[#575049]">
                    {formatBRL(z.currentPrice)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-semibold text-[#991B1B]">
                    {formatBRL(z.suggestedPrice)}
                  </td>
                  <td className="py-2.5 px-2 text-right text-[#D97706] font-medium">
                    {formatBRL(z.maintenanceReserveSuggested)}
                  </td>
                  <td className="py-2.5 pl-2 text-right font-semibold text-[#16A34A]">
                    {formatBRL(z.pocketNetSuggested)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="p-3.5 rounded-lg bg-[#FAF9F7] border border-[#E6E2DC]">
            <p className="text-xs text-[#575049]">2º Mimo Opcional (Champanhe + Chocolate)</p>
            <p className="font-mono text-lg font-semibold text-[#171412] mt-0.5 tabular-nums">
              Cobrar + {formatBRL(calc.suggestedSecondGiftExtra)}
            </p>
            <p className="text-[11px] text-[#575049]">
              Custo real do chocolate + embalagem: {formatBRL(calc.secondGiftBaseCost)}
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-[#FAF9F7] border border-[#E6E2DC]">
            <p className="text-xs text-[#575049]">
              Reserva Manutenção ({calc.safeEvents} eventos/mês)
            </p>
            <p className="font-mono text-lg font-semibold text-[#D97706] mt-0.5 tabular-nums">
              ~ {formatBRL(calc.monthlyMaintenanceEstimate)} / mês
            </p>
            <p className="text-[11px] text-[#575049]">
              {inputs.maintenanceReservePercent}% do lucro separado para revisões, pneus e som
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-[#16A34A]/5 border border-[#16A34A]/25">
            <p className="text-xs text-[#575049]">
              Lucro Livre Estimado ({calc.safeEvents} eventos/mês)
            </p>
            <p className="font-mono text-lg font-semibold text-[#16A34A] mt-0.5 tabular-nums">
              ~ {formatBRL(calc.monthlyPocketEstimate)} / mês
            </p>
            <p className="text-[11px] text-[#575049]">
              Já descontando equipe, insumos, gasolina, imposto e manutenção
            </p>
          </div>
        </div>
      </div>

      {/* Edição Fina de Todos os Custos + Simulador por KM */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-[#E6E2DC] rounded-xl p-5 sm:p-6 space-y-6">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E6E2DC]">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#991B1B]" />
              <h3 className="text-base font-semibold text-[#171412]">
                Ajustar Custos (atualiza a tabela na hora)
              </h3>
            </div>
            <span className="text-xs text-[#575049]">Salvo automaticamente</span>
          </div>

          {/* Equipe e Mimos */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#575049] mb-1">
                Motorista (R$)
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={inputs.driverPerEvent}
                onChange={(e) => updateNumber('driverPerEvent', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#575049] mb-1">
                Locutora (R$)
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={inputs.announcerPerEvent}
                onChange={(e) => updateNumber('announcerPerEvent', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#575049] mb-1">
                Champanhe (R$)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={inputs.champagneCost}
                onChange={(e) => updateNumber('champagneCost', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#575049] mb-1">
                Chocolate (R$)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={inputs.chocolateCost}
                onChange={(e) => updateNumber('chocolateCost', e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#575049] mb-1">
                Decoração embalagem (R$)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={inputs.packagingDecorCost}
                onChange={(e) =>
                  updateNumber('packagingDecorCost', e.target.value)
                }
                className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#575049] mb-1">
                Balões / som (R$)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={inputs.balloonsSoundDecorCost}
                onChange={(e) =>
                  updateNumber('balloonsSoundDecorCost', e.target.value)
                }
                className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
              />
            </div>
          </div>

          {/* Fogos por caixa */}
          <div className="pt-4 border-t border-[#E6E2DC] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#991B1B]">
                <Flame className="w-3.5 h-3.5" />
                3 Fogos por Evento (calculado por caixa)
              </span>
              <span className="font-mono text-xs font-semibold text-[#171412] tabular-nums">
                Total: {formatBRL(calc.totalFireworksUnit)} / evento
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#FAF9F7] border border-[#E6E2DC] space-y-2">
                <div className="flex justify-between">
                  <span className="font-semibold text-[#171412]">12x1</span>
                  <span className="font-mono text-[#991B1B] font-semibold">
                    {formatBRL(calc.fw12x1Unit)}/un
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-[#575049]">Caixa (R$)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={inputs.fw12x1BoxPrice}
                      onChange={(e) => updateNumber('fw12x1BoxPrice', e.target.value)}
                      className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-[#E6E2DC] rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#575049]">Qtd</label>
                    <input
                      type="number"
                      min={1}
                      step="1"
                      value={inputs.fw12x1BoxUnits}
                      onChange={(e) => updateNumber('fw12x1BoxUnits', e.target.value)}
                      className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-[#E6E2DC] rounded"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#FAF9F7] border border-[#E6E2DC] space-y-2">
                <div className="flex justify-between">
                  <span className="font-semibold text-[#171412]">Estrelinha</span>
                  <span className="font-mono text-[#991B1B] font-semibold">
                    {formatBRL(calc.fwSparklerUnit)}/un
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-[#575049]">Caixa (R$)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={inputs.fwSparklerBoxPrice}
                      onChange={(e) =>
                        updateNumber('fwSparklerBoxPrice', e.target.value)
                      }
                      className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-[#E6E2DC] rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#575049]">Qtd</label>
                    <input
                      type="number"
                      min={1}
                      step="1"
                      value={inputs.fwSparklerBoxUnits}
                      onChange={(e) =>
                        updateNumber('fwSparklerBoxUnits', e.target.value)
                      }
                      className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-[#E6E2DC] rounded"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#FAF9F7] border border-[#E6E2DC] space-y-2">
                <div className="flex justify-between">
                  <span className="font-semibold text-[#171412]">Vulcão</span>
                  <span className="font-mono text-[#991B1B] font-semibold">
                    {formatBRL(calc.fwVolcanoUnit)}/un
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-[#575049]">Caixa (R$)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={inputs.fwVolcanoBoxPrice}
                      onChange={(e) =>
                        updateNumber('fwVolcanoBoxPrice', e.target.value)
                      }
                      className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-[#E6E2DC] rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#575049]">Qtd</label>
                    <input
                      type="number"
                      min={1}
                      step="1"
                      value={inputs.fwVolcanoBoxUnits}
                      onChange={(e) =>
                        updateNumber('fwVolcanoBoxUnits', e.target.value)
                      }
                      className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-[#E6E2DC] rounded"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Gasolina, Lucro e Imposto */}
          <div className="pt-4 border-t border-[#E6E2DC] space-y-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#991B1B]">
              <Car className="w-3.5 h-3.5" />
              Gasolina, Lucro (100%), Manutenção (20%) & Imposto
            </span>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#575049] mb-1">
                  Consumo (km/L)
                </label>
                <input
                  type="number"
                  min={1}
                  step="0.5"
                  value={inputs.carKmPerLiter}
                  onChange={(e) => updateNumber('carKmPerLiter', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#575049] mb-1">
                  Gasolina (R$/L)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={inputs.fuelPricePerLiter}
                  onChange={(e) =>
                    updateNumber('fuelPricePerLiter', e.target.value)
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#575049] mb-1">
                  Lucro s/ custo (%)
                </label>
                <input
                  type="number"
                  min={0}
                  step="5"
                  value={inputs.targetMarkupPercent}
                  onChange={(e) =>
                    updateNumber('targetMarkupPercent', e.target.value)
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#575049] mb-1">
                  Reserva manut. (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={80}
                  step="5"
                  value={inputs.maintenanceReservePercent}
                  onChange={(e) =>
                    updateNumber('maintenanceReservePercent', e.target.value)
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              {(
                [
                  { id: 'mei', label: 'MEI (DAS fixo)' },
                  { id: 'simples', label: 'Simples Nacional (6%)' },
                  { id: 'custom', label: 'Alíquota Personalizada' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleRegimeChange(opt.id)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg border text-left transition-colors ${
                    inputs.taxRegime === opt.id
                      ? 'bg-[#991B1B] border-[#991B1B] text-white'
                      : 'bg-[#FAF9F7] border-[#E6E2DC] text-[#575049] hover:text-[#171412]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {inputs.taxRegime === 'mei' ? (
                <div>
                  <label className="block text-xs font-medium text-[#575049] mb-1">
                    DAS MEI mensal (R$)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={inputs.meiMonthlyDas}
                    onChange={(e) => updateNumber('meiMonthlyDas', e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-[#575049] mb-1">
                    Imposto sobre venda (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step="0.5"
                    value={inputs.variableTaxPercent}
                    onChange={(e) =>
                      updateNumber('variableTaxPercent', e.target.value)
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#575049] mb-1">
                  Taxa Ton / Cartão (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={25}
                  step="0.5"
                  value={inputs.cardFeePercent}
                  onChange={(e) => updateNumber('cardFeePercent', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#575049] mb-1">
                  Média eventos / mês
                </label>
                <input
                  type="number"
                  min={1}
                  step="1"
                  value={inputs.monthlyEvents}
                  onChange={(e) => updateNumber('monthlyEvents', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Simulador Rápido para Qualquer Distância */}
        <div className="xl:col-span-5 bg-white border border-[#E6E2DC] rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h3 className="font-display text-xl font-semibold text-[#171412]">
              Simulador por Distância (km de ida)
            </h3>
            <p className="text-xs text-[#575049] mt-0.5">
              Teste qualquer bairro distante (Paulista, Cabo, Abreu e Lima...) digitando a distância só de ida no Google Maps.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#575049] mb-1">
              Distância só de ida a partir do Ipsep (km)
            </label>
            <input
              type="number"
              min={0.5}
              step="0.5"
              value={inputs.sampleOneWayKm}
              onChange={(e) => updateNumber('sampleOneWayKm', e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAF9F7] border border-[#E6E2DC] rounded-lg focus:outline-none focus:border-[#991B1B]"
            />
            <p className="text-[11px] text-[#575049] mt-1">
              Ida + volta: <strong>{calc.sample.roundTripKm.toFixed(1)} km</strong> · Gasto de gasolina:{' '}
              <strong className="font-mono text-[#171412]">
                {formatBRL(calc.sample.fuelCost)}
              </strong>{' '}
              ({formatBRL(calc.fuelCostPerKmDriven)}/km rodado)
            </p>
          </div>

          <div className="space-y-2 text-sm pb-4 border-b border-[#E6E2DC]">
            <div className="flex justify-between">
              <span className="text-[#575049]">Equipe (Motorista + Locutora)</span>
              <span className="font-mono text-[#171412] tabular-nums">
                {formatBRL(calc.teamCost)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#575049]">Champanhe + Embalagem + Fogos</span>
              <span className="font-mono text-[#171412] tabular-nums">
                {formatBRL(calc.suppliesCost)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#575049]">Gasolina (ida + volta)</span>
              <span className="font-mono text-[#171412] tabular-nums">
                {formatBRL(calc.sample.fuelCost)}
              </span>
            </div>
            {inputs.taxRegime === 'mei' && (
              <div className="flex justify-between">
                <span className="text-[#575049]">Rateio DAS MEI</span>
                <span className="font-mono text-[#171412] tabular-nums">
                  {formatBRL(calc.meiPerEvent)}
                </span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-[#E6E2DC] font-semibold">
              <span className="text-[#171412]">Custo Total deste Evento</span>
              <span className="font-mono text-[#171412] tabular-nums">
                {formatBRL(calc.sample.totalCost)}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#991B1B]/5 border border-[#991B1B]/30 space-y-2">
            <div className="flex justify-between items-baseline">
              <span className="text-xs font-semibold text-[#991B1B]">
                Preço Ideal para Cobrar
              </span>
              <span className="font-mono text-2xl font-semibold text-[#991B1B] tabular-nums">
                {formatBRL(calc.sample.suggestedPrice)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-[#36312C]">
              <span>Lucro Total ({inputs.targetMarkupPercent}%+)</span>
              <span className="font-mono font-semibold text-[#171412] tabular-nums">
                {formatBRL(calc.sample.totalProfitSuggested)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-[#36312C]">
              <span>Reserva Manutenção ({inputs.maintenanceReservePercent}% do lucro)</span>
              <span className="font-mono font-semibold text-[#D97706] tabular-nums">
                {formatBRL(calc.sample.maintenanceReserveSuggested)}
              </span>
            </div>
            <div className="flex justify-between text-xs font-semibold pt-1.5 border-t border-[#991B1B]/15">
              <span className="text-[#171412]">Lucro Livre no Bolso</span>
              <span className="font-mono text-sm text-[#16A34A] tabular-nums">
                {formatBRL(calc.sample.pocketNetSuggested)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
