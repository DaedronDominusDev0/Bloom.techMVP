import { prisma } from '../config/prisma.js';
import { HybridWeatherService, HybridCalibrationMeta } from './hybrid-weather.service.js';
import { PhenologyService } from './phenology.service.js';

export interface DailyWaterBalanceEntry {
    date: string;
    precipitacao: number; // mm
    eto: number; // mm
    pMenosEto: number; // mm
    armazenamento: number; // ARM (mm)
    capacidadeArmazenamento: number; // CAD (mm)
    porcentagemAguaDisponivel: number; // %
    deficitHidrico: number; // DEF (mm)
    excedenteHidrico: number; // EXC (mm)
    statusEstresse: 'NORMAL' | 'ATENCAO' | 'CRITICO';
    isHistorico: boolean;
    isHoje: boolean;
}

export interface FieldWaterBalanceReport {
    talhaoId: string;
    nomeTalhao: string;
    propriedadeNome: string;
    texturaSolo: string;
    cad: number;
    balancoHistoricoEPrevisao: DailyWaterBalanceEntry[];
    resumo: {
        deficitTotalPeriodo: number;
        excedenteTotalPeriodo: number;
        riscoSecaImediato: boolean;
    };
    calibracaoHibrida?: HybridCalibrationMeta;
    culturaAssociada?: any;
}

export class WaterBalanceService {
    private hybridWeatherService: HybridWeatherService;
    private phenologyService: PhenologyService;

    constructor() {
        this.hybridWeatherService = new HybridWeatherService();
        this.phenologyService = new PhenologyService();
    }

    /**
     * Executa o cálculo sequencial do balanço hídrico diário nos últimos 15 dias e próximos 7 dias
     */
    async calculateForField(talhaoId: string, usuarioId: string): Promise<FieldWaterBalanceReport> {
        const talhao = await prisma.talhao.findFirst({
            where: {
                id: talhaoId,
                propriedade: { usuarioId },
            },
            include: {
                propriedade: true,
                culturas: {
                    orderBy: { dataPlantio: 'desc' },
                    take: 1,
                },
            },
        });

        if (!talhao) {
            throw new Error('TALHAO_NAO_ENCONTRADO');
        }

        const cad = talhao.cadPadrao;
        // Solicita 15 dias passados (histórico observado/Open-Meteo) + 7 dias futuros (MOS calibrado) = 22 dias
        const weather = await this.hybridWeatherService.getForecastForProperty(
            talhao.propriedade.id,
            15,
            talhao.id
        );

        const hojeStr = new Date().toISOString().split('T')[0];
        const balanco: DailyWaterBalanceEntry[] = [];
        // Assumimos solo inicialmente a 70% da CAD se não houver série anterior
        let armAnterior = cad * 0.7;
        let deficitTotal = 0;
        let excedenteTotal = 0;

        for (const day of weather.daily) {
            const p = day.precipitationSum;
            const eto = day.et0FaoEvapotranspiration;
            const pMenosEto = p - eto;

            let armAtual = 0;
            let excedente = 0;
            let deficit = 0;

            if (pMenosEto >= 0) {
                // Chuva supriu a demanda evaporativa
                armAtual = armAnterior + pMenosEto;
                if (armAtual > cad) {
                    excedente = armAtual - cad;
                    armAtual = cad;
                }
                deficit = 0;
            } else {
                // Déficit: solo perde umidade exponencialmente
                // ARM = CAD * exp(negAcumulado / CAD)
                armAtual = armAnterior * Math.exp(pMenosEto / cad);
                deficit = eto - (p + (armAnterior - armAtual));
            }

            armAtual = parseFloat(armAtual.toFixed(1));
            deficit = parseFloat(Math.max(0, deficit).toFixed(1));
            excedente = parseFloat(Math.max(0, excedente).toFixed(1));

            deficitTotal += deficit;
            excedenteTotal += excedente;
            armAnterior = armAtual;

            const pctAgua = parseFloat(((armAtual / cad) * 100).toFixed(1));
            let statusEstresse: 'NORMAL' | 'ATENCAO' | 'CRITICO' = 'NORMAL';

            if (pctAgua < 35) {
                statusEstresse = 'CRITICO';
            } else if (pctAgua < 55) {
                statusEstresse = 'ATENCAO';
            }

            const isHistorico = day.date < hojeStr;
            const isHoje = day.date === hojeStr;

            balanco.push({
                date: day.date,
                precipitacao: p,
                eto,
                pMenosEto: parseFloat(pMenosEto.toFixed(1)),
                armazenamento: armAtual,
                capacidadeArmazenamento: cad,
                porcentagemAguaDisponivel: pctAgua,
                deficitHidrico: deficit,
                excedenteHidrico: excedente,
                statusEstresse,
                isHistorico,
                isHoje,
            });
        }

        // Se houver cultura ativa, calculamos a análise fenológica completa com previsão GDA
        let culturaInfo = null;
        const culturaAtiva = talhao.culturas[0];
        if (culturaAtiva) {
            let somaGda = 0;
            for (const day of weather.daily) {
                somaGda += this.phenologyService.calculateDailyGDA(
                    day.temperatureMax,
                    day.temperatureMin,
                    10.0
                );
            }
            const gdaDiarioMedio = weather.daily.length > 0
                ? parseFloat((somaGda / weather.daily.length).toFixed(1))
                : 13.5;

            const hoje = new Date();
            const dataPlantio = new Date(culturaAtiva.dataPlantio);
            const diffTime = Math.max(0, hoje.getTime() - dataPlantio.getTime());
            const diasAposPlantio = Math.floor(diffTime / (1000 * 60 * 60 * 24));

            let gdaAcumulado = parseFloat((diasAposPlantio * gdaDiarioMedio).toFixed(1));

            const analiseFenologica = this.phenologyService.estimateStageByGDA(
                culturaAtiva.tipo,
                gdaAcumulado,
                gdaDiarioMedio
            );

            culturaInfo = {
                culturaId: culturaAtiva.id,
                cultura: culturaAtiva.tipo,
                estadioCadastrado: culturaAtiva.estadioAtual,
                produtividadeEsperada: culturaAtiva.produtividadeEsperada,
                dataPlantio: culturaAtiva.dataPlantio,
                diasAposPlantio,
                gdaDiarioMedio,
                analiseFenologica,
            };
        }

        return {
            talhaoId: talhao.id,
            nomeTalhao: talhao.nome,
            propriedadeNome: talhao.propriedade.nome,
            texturaSolo: talhao.texturaSolo,
            cad,
            balancoHistoricoEPrevisao: balanco,
            resumo: {
                deficitTotalPeriodo: parseFloat(deficitTotal.toFixed(1)),
                excedenteTotalPeriodo: parseFloat(excedenteTotal.toFixed(1)),
                riscoSecaImediato: balanco.some((b) => b.statusEstresse === 'CRITICO' && !b.isHistorico),
            },
            calibracaoHibrida: weather.calibracao,
            culturaAssociada: culturaInfo,
        };
    }
}