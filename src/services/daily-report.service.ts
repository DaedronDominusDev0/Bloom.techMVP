import { prisma } from '../config/prisma.js';
import { HybridWeatherService } from './hybrid-weather.service.js';
import { OperationalWindowService } from './operational-window.service.js';
import { WaterBalanceService } from './water-balance.service.js';
import { EmailService } from './email.service.js';

export class DailyReportService {
    private hybridWeatherService = new HybridWeatherService();
    private operationalService = new OperationalWindowService();
    private waterBalanceService = new WaterBalanceService();
    private emailService = new EmailService();

    async getDailyReport(propriedadeId: string, usuarioId: string) {
        const propriedade = await prisma.propriedadeRural.findFirst({
            where: { id: propriedadeId, usuarioId },
            include: {
                talhoes: {
                    include: { culturas: true },
                },
            },
        });

        if (!propriedade) {
            throw new Error('PROPRIEDADE_NAO_ENCONTRADA');
        }

        const weather = await this.hybridWeatherService.getForecastForProperty(propriedade.id);

        const operational = await this.operationalService.getOperationalWindows(
            propriedadeId,
            usuarioId
        );

        // Processa o balanço hídrico de cada talhão
        const balancoTalhoes = await Promise.all(
            propriedade.talhoes.map((t) =>
                this.waterBalanceService.calculateForField(t.id, usuarioId)
            )
        );

        const hoje = weather.daily[0];

        // Consolidação de alertas imediatos
        const alertas: { tipo: string; mensagem: string; severidade: 'ALTA' | 'MEDIA' | 'BAIXA' }[] = [];

        if (hoje.temperatureMin <= 3) {
            alertas.push({ tipo: 'GEADA', mensagem: `Risco de geada: mín. de ${hoje.temperatureMin}°C`, severidade: 'ALTA' });
        }
        if (hoje.precipitationSum >= 20) {
            alertas.push({ tipo: 'MAQUINARIO', mensagem: `Chuva expressiva (${hoje.precipitationSum} mm): solo com restrição de tráfego`, severidade: 'MEDIA' });
        }
        balancoTalhoes.forEach((bt) => {
            if (bt.resumo.riscoSecaImediato) {
                alertas.push({ tipo: 'ESTRESSE_HIDRICO', mensagem: `Déficit hídrico crítico no ${bt.nomeTalhao}`, severidade: 'ALTA' });
            }
        });

        if (weather.calibracao.alertaNowcasting) {
            alertas.push({
                tipo: 'NOWCASTING_BAROMETRICO',
                mensagem: 'Queda barométrica brusca na estação local com umidade elevada: risco iminente de chuva/frente instável nas próximas horas.',
                severidade: 'ALTA',
            });
        }

        return {
            propriedade: {
                id: propriedade.id,
                nome: propriedade.nome,
                cidade: propriedade.cidade,
                estado: propriedade.estado,
                areaHectares: propriedade.areaHectares,
            },
            dataEmissao: new Date().toISOString(),
            resumoHoje: {
                tempMin: hoje.temperatureMin,
                tempMax: hoje.temperatureMax,
                chuvaPrevistaMm: hoje.precipitationSum,
                etoMm: hoje.et0FaoEvapotranspiration,
                saldoHidricoMm: parseFloat((hoje.precipitationSum - hoje.et0FaoEvapotranspiration).toFixed(1)),
            },
            alertas,
            pulverizacaoHoje: operational.janelasPulverizacaoProximas24h.slice(0, 12), // próximas 12h
            operacaoAtual: operational.condicaoAtual,
            proximaJanelaPulverizacao: operational.proximaJanelaFavoravel,
            dadosAtualizadosEm: operational.atualizadoEm,
            calibracaoHibrida: weather.calibracao,
            previsaoSemanal: weather.daily,
            talhoes: balancoTalhoes,
        };
    }

    /**
     * Gera o relatório diário consolidado e dispara para o e-mail de destino
     */
    async sendReportEmail(
        propriedadeId: string,
        usuarioId: string,
        emailDestinatario?: string
    ) {
        const report = await this.getDailyReport(propriedadeId, usuarioId);

        let destinatario = emailDestinatario?.trim();
        let nomeDestinatario: string | undefined;

        if (!destinatario) {
            const usuario = await prisma.usuario.findUnique({
                where: { id: usuarioId },
                select: { email: true, nome: true },
            });
            if (!usuario || !usuario.email) {
                throw new Error('EMAIL_USUARIO_NAO_ENCONTRADO');
            }
            destinatario = usuario.email;
            nomeDestinatario = usuario.nome;
        }

        const resultadoEnvio = await this.emailService.sendDailyReport(
            destinatario,
            report,
            nomeDestinatario
        );

        return {
            ...resultadoEnvio,
            propriedadeNome: report.propriedade.nome,
            dataEmissao: report.dataEmissao,
        };
    }
}
