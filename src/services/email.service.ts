import nodemailer, { Transporter } from 'nodemailer';

export interface EmailDispatchResult {
  success: boolean;
  messageId?: string;
  previewUrl?: string | false;
  destinatario: string;
  erro?: string;
}

export class EmailService {
  private transporter: Transporter | null = null;

  private async getTransporter(): Promise<Transporter> {
    if (this.transporter) {
      return this.transporter;
    }

    const host = process.env.SMTP_HOST;
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
    } else {
      // Cria conta de teste no Ethereal em ambiente de desenvolvimento se não houver SMTP configurado
      console.log('[EmailService] SMTP não configurado no .env. Gerando conta de teste Ethereal...');
      const testAccount = await nodemailer.createTestAccount();
      this.transporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass,
        },
      });
    }

    return this.transporter;
  }

  /**
   * Constrói o HTML diagramado e executivo do Relatório Diário Agroclimático
   */
  private buildReportHtml(report: any, recipientName?: string): string {
    const dataFormatada = new Date(report.dataEmissao).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const saldoHidrico = parseFloat(
      (report.resumoHoje.chuvaPrevistaMm - report.resumoHoje.etoMm).toFixed(1)
    );

    // Alertas
    let alertasHtml = '';
    if (report.alertas && report.alertas.length > 0) {
      alertasHtml = report.alertas
        .map((a: any) => {
          const isAlta = a.severidade === 'ALTA';
          const bg = isAlta ? '#fef2f2' : '#fffbeb';
          const border = isAlta ? '#f87171' : '#fcd34d';
          const text = isAlta ? '#991b1b' : '#92400e';
          const icon = isAlta ? '🚨' : '⚠️';
          return `
            <div style="background-color: ${bg}; border-left: 4px solid ${border}; padding: 12px 16px; margin-bottom: 8px; border-radius: 6px;">
              <span style="font-weight: bold; color: ${text}; font-size: 14px;">${icon} [${a.tipo}]</span>
              <p style="margin: 4px 0 0 0; color: ${text}; font-size: 13px;">${a.mensagem}</p>
            </div>
          `;
        })
        .join('');
    } else {
      alertasHtml = `
        <div style="background-color: #f0fdf4; border-left: 4px solid #4ade80; padding: 12px 16px; border-radius: 6px; color: #166534; font-size: 13px;">
          ✅ <strong>Condições Estáveis:</strong> Nenhum alerta meteorológico crítico para hoje.
        </div>
      `;
    }

    // Janelas de Pulverização (Próximas 12h)
    let pulverizacaoHtml = '';
    if (report.pulverizacaoHoje && report.pulverizacaoHoje.length > 0) {
      const rows = report.pulverizacaoHoje
        .map((p: any) => {
          const hora = p.time.includes('T') ? p.time.split('T')[1].slice(0, 5) : p.time;
          let badgeColor = '#15803d';
          let badgeBg = '#dcfce7';
          if (p.status === 'ATENCAO') {
            badgeColor = '#b45309';
            badgeBg = '#fef3c7';
          } else if (p.status === 'INADEQUADO') {
            badgeColor = '#b91c1c';
            badgeBg = '#fee2e2';
          }

          return `
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 8px 10px; font-weight: 600; font-size: 12px;">${hora}</td>
              <td style="padding: 8px 10px;">
                <span style="background-color: ${badgeBg}; color: ${badgeColor}; font-weight: bold; font-size: 11px; padding: 3px 8px; border-radius: 12px;">
                  ${p.status}
                </span>
              </td>
              <td style="padding: 8px 10px; font-size: 12px;">${p.temperature}°C</td>
              <td style="padding: 8px 10px; font-size: 12px;">${p.relativeHumidity}%</td>
              <td style="padding: 8px 10px; font-size: 12px;">${p.windSpeed} km/h</td>
              <td style="padding: 8px 10px; font-size: 12px; font-weight: 600;">${p.deltaT}°C</td>
              <td style="padding: 8px 10px; font-size: 11px; color: #64748b;">${p.motivo}</td>
            </tr>
          `;
        })
        .join('');

      pulverizacaoHtml = `
        <table style="width: 100%; border-collapse: collapse; margin-top: 10px; text-align: left;">
          <thead>
            <tr style="background-color: #f8fafc; color: #475569; font-size: 11px; text-transform: uppercase;">
              <th style="padding: 8px 10px;">Hora</th>
              <th style="padding: 8px 10px;">Status</th>
              <th style="padding: 8px 10px;">Temp.</th>
              <th style="padding: 8px 10px;">Umidade</th>
              <th style="padding: 8px 10px;">Vento</th>
              <th style="padding: 8px 10px;">ΔT</th>
              <th style="padding: 8px 10px;">Recomendação</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      `;
    }

    // Previsão Semanal
    let previsaoHtml = '';
    if (report.previsaoSemanal && report.previsaoSemanal.length > 0) {
      const rows = report.previsaoSemanal
        .map((d: any) => {
          const dataLabel = new Date(d.date + 'T12:00:00Z').toLocaleDateString('pt-BR', {
            weekday: 'short',
            day: '2-digit',
            month: '2-digit',
          });

          return `
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 8px 10px; font-weight: 600; font-size: 12px;">${dataLabel}</td>
              <td style="padding: 8px 10px; font-size: 12px; color: #2563eb;">${d.temperatureMin}°C</td>
              <td style="padding: 8px 10px; font-size: 12px; color: #dc2626; font-weight: 600;">${d.temperatureMax}°C</td>
              <td style="padding: 8px 10px; font-size: 12px; color: #0284c7; font-weight: bold;">${d.precipitationSum} mm</td>
              <td style="padding: 8px 10px; font-size: 12px; color: #64748b;">${d.et0FaoEvapotranspiration} mm</td>
            </tr>
          `;
        })
        .join('');

      previsaoHtml = `
        <table style="width: 100%; border-collapse: collapse; margin-top: 10px; text-align: left;">
          <thead>
            <tr style="background-color: #f8fafc; color: #475569; font-size: 11px; text-transform: uppercase;">
              <th style="padding: 8px 10px;">Data</th>
              <th style="padding: 8px 10px;">Mínima</th>
              <th style="padding: 8px 10px;">Máxima</th>
              <th style="padding: 8px 10px;">Chuva</th>
              <th style="padding: 8px 10px;">ET₀</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      `;
    }

    // Talhões e Balanço Hídrico
    let talhoesHtml = '';
    if (report.talhoes && report.talhoes.length > 0) {
      talhoesHtml = report.talhoes
        .map((t: any) => {
          const cultura = t.culturaAssociada ? `${t.culturaAssociada.cultura} (${t.culturaAssociada.estadioCadastrado})` : 'Sem cultura ativa';
          const riscoSeca = t.resumo.riscoSecaImediato
            ? '<span style="color: #b91c1c; font-weight: bold;">CRÍTICO 🚨</span>'
            : '<span style="color: #15803d; font-weight: bold;">NORMAL ✅</span>';

          return `
            <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; margin-bottom: 10px;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                <strong style="color: #065f46; font-size: 14px;">🌱 ${t.nomeTalhao}</strong>
                <span style="font-size: 12px;">Solo: ${t.texturaSolo} (CAD: ${t.cad} mm)</span>
              </div>
              <div style="font-size: 12px; color: #334155; line-height: 1.6;">
                <div>Cultura: <strong>${cultura}</strong></div>
                <div>Déficit Total no Período: <strong>${t.resumo.deficitTotalPeriodo} mm</strong> | Excedente: <strong>${t.resumo.excedenteTotalPeriodo} mm</strong></div>
                <div>Status Hídrico: ${riscoSeca}</div>
              </div>
            </div>
          `;
        })
        .join('');
    } else {
      talhoesHtml = '<p style="color: #94a3b8; font-size: 12px; font-style: italic;">Nenhum talhão monitorado cadastrado.</p>';
    }

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <title>Relatório Agroclimático Diário — ClimaSafra</title>
      </head>
      <body style="margin: 0; padding: 20px; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
        <div style="max-width: 680px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -2px rgba(0,0,0,0.1); border: 1px solid #e2e8f0;">
          
          <!-- Cabeçalho -->
          <div style="background: linear-gradient(135deg, #065f46 0%, #047857 100%); color: #ffffff; padding: 24px 30px;">
            <div style="display: flex; align-items: center; justify-content: space-between;">
              <div>
                <span style="text-transform: uppercase; font-size: 11px; letter-spacing: 1px; color: #a7f3d0; font-weight: bold;">Boletim Agroclimático Diário</span>
                <h1 style="margin: 4px 0 0 0; font-size: 22px; font-weight: 800;">${report.propriedade.nome}</h1>
                <p style="margin: 4px 0 0 0; font-size: 13px; color: #d1fae5;">📍 ${report.propriedade.cidade} - ${report.propriedade.estado} | ${report.propriedade.areaHectares} ha</p>
              </div>
              <div style="text-align: right; font-size: 11px; color: #d1fae5;">
                <div>Emissão:</div>
                <strong style="font-size: 12px; color: #ffffff;">${dataFormatada}</strong>
              </div>
            </div>
          </div>

          <div style="padding: 24px 30px;">
            ${recipientName ? `<p style="font-size: 14px; margin-top: 0; color: #475569;">Olá, <strong>${recipientName}</strong>. Segue o panorama agroclimático consolidado da sua propriedade para hoje:</p>` : ''}

            <!-- Bloco de Alertas -->
            <div style="margin-bottom: 24px;">
              <h3 style="font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px; color: #334155; margin-bottom: 10px; display: flex; align-items: center;">
                🚨 Alertas Meteorológicos e Operacionais
              </h3>
              ${alertasHtml}
            </div>

            <!-- Resumo de Hoje (KPIs) -->
            <div style="margin-bottom: 24px;">
              <h3 style="font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px; color: #334155; margin-bottom: 12px;">
                ☀️ Condições de Hoje
              </h3>
              <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px;">
                <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; text-align: center;">
                  <span style="font-size: 11px; color: #64748b; display: block;">Mínima</span>
                  <strong style="font-size: 18px; color: #2563eb;">${report.resumoHoje.tempMin}°C</strong>
                </div>
                <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; text-align: center;">
                  <span style="font-size: 11px; color: #64748b; display: block;">Máxima</span>
                  <strong style="font-size: 18px; color: #dc2626;">${report.resumoHoje.tempMax}°C</strong>
                </div>
                <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; text-align: center;">
                  <span style="font-size: 11px; color: #64748b; display: block;">Chuva Prevista</span>
                  <strong style="font-size: 18px; color: #0284c7;">${report.resumoHoje.chuvaPrevistaMm} mm</strong>
                </div>
                <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; text-align: center;">
                  <span style="font-size: 11px; color: #64748b; display: block;">Saldo Hídrico</span>
                  <strong style="font-size: 18px; color: ${saldoHidrico >= 0 ? '#16a34a' : '#ea580c'};">${saldoHidrico > 0 ? '+' : ''}${saldoHidrico} mm</strong>
                </div>
              </div>
            </div>

            <!-- Janelas de Pulverização -->
            <div style="margin-bottom: 24px;">
              <h3 style="font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px; color: #334155; margin-bottom: 8px;">
                🎯 Janelas Operacionais de Pulverização (Próximas 12h)
              </h3>
              ${pulverizacaoHtml}
            </div>

            <!-- Previsão 7 Dias -->
            <div style="margin-bottom: 24px;">
              <h3 style="font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px; color: #334155; margin-bottom: 8px;">
                📅 Previsão Agroclimática Semanal
              </h3>
              ${previsaoHtml}
            </div>

            <!-- Monitoramento dos Talhões -->
            <div style="margin-bottom: 20px;">
              <h3 style="font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px; color: #334155; margin-bottom: 12px;">
                🌾 Monitoramento Fenológico & Hídrico dos Talhões
              </h3>
              ${talhoesHtml}
            </div>

          </div>

          <!-- Rodapé -->
          <div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 30px; text-align: center; font-size: 12px; color: #64748b;">
            <p style="margin: 0;">🌱 <strong>ClimaSafra</strong> — Plataforma de Gestão Territorial & Inteligência Agroclimática</p>
            <p style="margin: 4px 0 0 0; font-size: 11px; color: #94a3b8;">Este é um e-mail automático gerado a partir de dados meteorológicos de alta resolução.</p>
          </div>

        </div>
      </body>
      </html>
    `;
  }

  /**
   * Envia o Relatório Diário Agroclimático para o e-mail de destino
   */
  async sendDailyReport(
    destinatario: string,
    report: any,
    nomeDestinatario?: string
  ): Promise<EmailDispatchResult> {
    try {
      const transporter = await this.getTransporter();
      const fromAddress = process.env.SMTP_FROM || '"ClimaSafra Inteligência" <relatorios@climasafra.com.br>';

      const htmlContent = this.buildReportHtml(report, nomeDestinatario);

      const info = await transporter.sendMail({
        from: fromAddress,
        to: destinatario,
        subject: `🌾 Boletim Agroclimático: ${report.propriedade.nome} — ${new Date().toLocaleDateString('pt-BR')}`,
        html: htmlContent,
      });

      const previewUrl = nodemailer.getTestMessageUrl(info);
      if (previewUrl) {
        console.log(`[EmailService] 📧 E-mail de teste enviado! Visualize aqui: ${previewUrl}`);
      }

      return {
        success: true,
        messageId: info.messageId,
        previewUrl: previewUrl || false,
        destinatario,
      };
    } catch (error: any) {
      console.error('[EmailService] Erro ao disparar e-mail:', error);
      return {
        success: false,
        destinatario,
        erro: error.message || 'Falha ao enviar e-mail',
      };
    }
  }
}
