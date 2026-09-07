export interface PhenologicalStageRequirement {
    estadio: string;
    descricao: string;
    gdaNecessario: number; // GDA acumulado necessário desde o plantio
    faseCriticaEstresse: boolean; // se déficit hídrico nesta fase causa queda drástica de produtividade
}

export interface CultivarThermalProfile {
    tipo: string;
    temperaturaBase: number; // Tb em °C
    gdaTotalCiclo: number;
    estadios: PhenologicalStageRequirement[];
}

// Perfis térmicos agronômicos calibrados para culturas principais
export const CROP_THERMAL_PROFILES: Record<string, CultivarThermalProfile> = {
    SOJA: {
        tipo: 'SOJA',
        temperaturaBase: 10.0,
        gdaTotalCiclo: 1350,
        estadios: [
            { estadio: 'VE', descricao: 'Emergência', gdaNecessario: 70, faseCriticaEstresse: false },
            { estadio: 'V4', descricao: '4º nó vegetativo', gdaNecessario: 350, faseCriticaEstresse: false },
            { estadio: 'R1', descricao: 'Início da floração', gdaNecessario: 650, faseCriticaEstresse: true },
            { estadio: 'R5', descricao: 'Início do enchimento de grãos', gdaNecessario: 950, faseCriticaEstresse: true },
            { estadio: 'R7', descricao: 'Início da maturação fisiológica', gdaNecessario: 1250, faseCriticaEstresse: false },
            { estadio: 'R8', descricao: 'Maturação completa / Colheita', gdaNecessario: 1350, faseCriticaEstresse: false },
        ],
    },
    MILHO: {
        tipo: 'MILHO',
        temperaturaBase: 10.0,
        gdaTotalCiclo: 1450,
        estadios: [
            { estadio: 'VE', descricao: 'Emergência', gdaNecessario: 80, faseCriticaEstresse: false },
            { estadio: 'V6', descricao: '6 folhas desenvolvidas', gdaNecessario: 400, faseCriticaEstresse: false },
            { estadio: 'VT', descricao: 'Pendoamento', gdaNecessario: 750, faseCriticaEstresse: true },
            { estadio: 'R1', descricao: 'Espigamento / Polinização', gdaNecessario: 850, faseCriticaEstresse: true },
            { estadio: 'R3', descricao: 'Grão leitoso', gdaNecessario: 1050, faseCriticaEstresse: true },
            { estadio: 'R6', descricao: 'Maturação fisiológica', gdaNecessario: 1450, faseCriticaEstresse: false },
        ],
    },
};

export class PhenologyService {
    /**
     * Calcula o GDA diário com base nas temperaturas máxima e mínima e Tb da cultura
     */
    calculateDailyGDA(tMax: number, tMin: number, tBase: number): number {
        const tMedia = (tMax + tMin) / 2;
        const gda = tMedia - tBase;
        return gda > 0 ? parseFloat(gda.toFixed(1)) : 0;
    }

    /**
     * Avalia a posição fenológica atual e os próximos marcos a partir de um GDA acumulado
     */
    estimateStageByGDA(culturaTipo: string, gdaAcumulado: number, gdaDiarioMedio: number = 13.5) {
        const perfil = CROP_THERMAL_PROFILES[culturaTipo.toUpperCase()] || CROP_THERMAL_PROFILES.SOJA;

        let estadioAtual = perfil.estadios[0];
        let proximoEstadio = perfil.estadios[1] || null;

        for (let i = 0; i < perfil.estadios.length; i++) {
            if (gdaAcumulado >= perfil.estadios[i].gdaNecessario) {
                estadioAtual = perfil.estadios[i];
                proximoEstadio = perfil.estadios[i + 1] || null;
            } else {
                break;
            }
        }

        const progressoCiclo = Math.min(100, parseFloat(((gdaAcumulado / perfil.gdaTotalCiclo) * 100).toFixed(1)));
        const gdaParaProximo = proximoEstadio ? Math.max(0, proximoEstadio.gdaNecessario - gdaAcumulado) : 0;
        const diasRestantesParaProximo = proximoEstadio ? Math.ceil(gdaParaProximo / gdaDiarioMedio) : 0;
        const diasRestantesParaColheita = Math.max(0, Math.ceil((perfil.gdaTotalCiclo - gdaAcumulado) / gdaDiarioMedio));

        const dataColheita = new Date();
        dataColheita.setDate(dataColheita.getDate() + diasRestantesParaColheita);
        const dataEstimadaColheita = dataColheita.toISOString().split('T')[0];

        // Mapeia todos os estádios do ciclo com status e dias estimados
        const estadiosCiclo = perfil.estadios.map((e) => {
            const atingido = gdaAcumulado >= e.gdaNecessario;
            const isAtual = e.estadio === estadioAtual.estadio;
            const gdaRestante = Math.max(0, e.gdaNecessario - gdaAcumulado);
            const diasEstimados = atingido ? 0 : Math.ceil(gdaRestante / gdaDiarioMedio);

            return {
                estadio: e.estadio,
                descricao: e.descricao,
                gdaNecessario: e.gdaNecessario,
                faseCriticaEstresse: e.faseCriticaEstresse,
                status: isAtual ? ('ATUAL' as const) : atingido ? ('CONCLUIDO' as const) : ('FUTURO' as const),
                diasRestantesEstimados: diasEstimados,
            };
        });

        return {
            cultura: perfil.tipo,
            gdaAcumulado,
            gdaTotalCiclo: perfil.gdaTotalCiclo,
            gdaDiarioMedio,
            progressoCicloPercentual: progressoCiclo,
            estadioAtual: estadioAtual.estadio,
            descricaoEstadioAtual: estadioAtual.descricao,
            estaEmFaseCritica: estadioAtual.faseCriticaEstresse,
            proximoEstadio: proximoEstadio ? proximoEstadio.estadio : 'COLHEITA',
            descricaoProximoEstadio: proximoEstadio ? proximoEstadio.descricao : 'Maturação Completa e Colheita',
            gdaRestanteParaProximo: gdaParaProximo,
            diasRestantesParaProximo,
            diasRestantesParaColheita,
            dataEstimadaColheita,
            estadiosCiclo,
        };
    }
}