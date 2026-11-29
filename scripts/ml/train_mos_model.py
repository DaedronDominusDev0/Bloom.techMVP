#!/usr/bin/env python3
"""
Clima Safra — Treinamento Offline de Calibração Hiperlocal (MOS — Model Output Statistics)

Lê o dataset pareado gerado pelo endpoint GET /v1/telemetry/station/:stationId/dataset
(ou gera dados sintéticos com --synthetic para validação do pipeline), treina modelos de
correção de viés diurno/sistemático para temperatura, umidade, vento e precipitação,
calcula MAE/RMSE antes e depois da calibração e exporta um artefato JSON versionado
compatível com HybridWeatherService (models/mos_model_v1.json).

Uso:
  py scripts/ml/train_mos_model.py --synthetic --output models/mos_model_v1.json
  py scripts/ml/train_mos_model.py --input dataset_estacao.json --output models/mos_<id>.json
"""

from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import random
from typing import Any, Dict, List, Optional, Tuple


# Bibliotecas opcionais de Gradient Boosting para experimentação/avaliação completa
try:
    import xgboost as xgb  # type: ignore
    HAS_XGBOOST = True
except ImportError:
    HAS_XGBOOST = False

try:
    import lightgbm as lgb  # type: ignore
    HAS_LIGHTGBM = True
except ImportError:
    HAS_LIGHTGBM = False


SHRINKAGE_PRIOR_K = 12.0
RIDGE_LAMBDA = 2.0


def clamp(val: float, low: float, high: float) -> float:
    return max(low, min(high, val))


def generate_synthetic_dataset(hours: int = 168, seed: int = 42) -> Dict[str, Any]:
    """Gera série sintética realista simulando viés microclimático de baixada/encosta."""
    rng = random.Random(seed)
    base_time = datetime(2026, 11, 1, 0, 0, tzinfo=timezone.utc)
    registros: List[Dict[str, Any]] = []

    for h in range(hours):
        dt = base_time + timedelta(hours=h)
        hour_utc = dt.hour
        hour_sin = round(math.sin((2.0 * math.pi * hour_utc) / 24.0), 4)
        hour_cos = round(math.cos((2.0 * math.pi * hour_utc) / 24.0), 4)

        # Simulação de previsão macro Open-Meteo
        macro_temp = 23.0 - 5.5 * hour_cos + 1.2 * hour_sin + rng.gauss(0, 0.4)
        macro_hum = clamp(68.0 + 16.0 * hour_cos - 3.0 * hour_sin + rng.gauss(0, 1.5), 25.0, 98.0)
        macro_wind = max(1.0, 8.5 - 2.0 * hour_cos + rng.gauss(0, 0.8))
        macro_rain = 2.4 if (h % 29 == 0) else (0.8 if (h % 41 == 0) else 0.0)

        # Viés sistemático + ciclo diurno do microclima local
        bias_temp = 1.6 + 0.7 * hour_sin - 0.5 * hour_cos
        bias_hum = -5.0 - 2.5 * hour_sin + 1.8 * hour_cos
        bias_wind = -1.4 + 0.4 * hour_cos

        obs_temp = macro_temp + bias_temp + rng.gauss(0, 0.35)
        obs_hum = clamp(macro_hum + bias_hum + rng.gauss(0, 1.2), 15.0, 100.0)
        obs_wind = max(0.0, macro_wind + bias_wind + rng.gauss(0, 0.5))
        obs_rain = round(macro_rain * 1.18 + (rng.uniform(0.0, 0.2) if macro_rain > 0 else 0.0), 2)

        registros.append(
            {
                "horaUtc": dt.isoformat().replace("+00:00", "Z"),
                "observado": {
                    "temperaturaAr": round(obs_temp, 2),
                    "umidadeRelativa": round(obs_hum, 2),
                    "velocidadeVento": round(obs_wind, 2),
                    "precipitacaoMm": round(obs_rain, 2),
                },
                "features": {
                    "hourSin": hour_sin,
                    "hourCos": hour_cos,
                },
                "previsaoMacro": {
                    "fontePrevisao": "OPEN_METEO",
                    "temperaturaPrevista": round(macro_temp, 2),
                    "umidadePrevista": round(macro_hum, 2),
                    "velocidadeVentoPrevista": round(macro_wind, 2),
                    "precipitacaoPrevistaMm": round(macro_rain, 2),
                },
                "errosResiduais": {
                    "temperatura": round(obs_temp - macro_temp, 3),
                    "umidade": round(obs_hum - macro_hum, 3),
                    "precipitacao": round(obs_rain - macro_rain, 3),
                    "vento": round(obs_wind - macro_wind, 3),
                },
            }
        )

    return {
        "estacao": {"id": None, "identificador": "SYNTHETIC-DEMO"},
        "origemDataset": "SYNTHETIC_DEMO",
        "registros": registros,
    }


def fit_centered_ridge_harmonic(
    sins: List[float],
    coss: List[float],
    targets: List[float],
    confidence: float,
    max_abs_bias: float,
) -> Dict[str, float]:
    n = len(targets)
    if n == 0 or confidence <= 0:
        return {"intercept": 0.0, "hourSinWeight": 0.0, "hourCosWeight": 0.0}

    mean_y = sum(targets) / n
    if n < 6:
        return {
            "intercept": round(clamp(confidence * mean_y, -max_abs_bias, max_abs_bias), 4),
            "hourSinWeight": 0.0,
            "hourCosWeight": 0.0,
        }

    mean_sin = sum(sins) / n
    mean_cos = sum(coss) / n

    s11 = RIDGE_LAMBDA
    s12 = 0.0
    s22 = RIDGE_LAMBDA
    b1 = 0.0
    b2 = 0.0

    for s, c, y in zip(sins, coss, targets):
        z1 = s - mean_sin
        z2 = c - mean_cos
        r = y - mean_y
        s11 += z1 * z1
        s12 += z1 * z2
        s22 += z2 * z2
        b1 += z1 * r
        b2 += z2 * r

    det = s11 * s22 - s12 * s12
    beta_sin = 0.0
    beta_cos = 0.0
    if abs(det) > 1e-9:
        beta_sin = (b1 * s22 - b2 * s12) / det
        beta_cos = (s11 * b2 - s12 * b1) / det

    raw_intercept = mean_y - beta_sin * mean_sin - beta_cos * mean_cos

    return {
        "intercept": round(clamp(confidence * raw_intercept, -max_abs_bias, max_abs_bias), 4),
        "hourSinWeight": round(clamp(confidence * beta_sin, -max_abs_bias / 2.0, max_abs_bias / 2.0), 4),
        "hourCosWeight": round(clamp(confidence * beta_cos, -max_abs_bias / 2.0, max_abs_bias / 2.0), 4),
    }


def evaluate_gbdt_reference(
    X: List[List[float]], y: List[float]
) -> Tuple[str, Optional[float]]:
    """Quando XGBoost/LightGBM estiverem disponíveis, calcula RMSE de referência não-linear."""
    if len(X) < 12:
        return "ridge_harmonico_puro", None

    if HAS_XGBOOST:
        model = xgb.XGBRegressor(n_estimators=40, max_depth=3, learning_rate=0.08, verbosity=0)
        model.fit(X, y)
        preds = model.predict(X)
        rmse = math.sqrt(sum((yi - float(pi)) ** 2 for yi, pi in zip(y, preds)) / len(y))
        return "xgboost+ridge_harmonico", round(rmse, 4)

    if HAS_LIGHTGBM:
        model = lgb.LGBMRegressor(n_estimators=40, max_depth=3, learning_rate=0.08, verbose=-1)
        model.fit(X, y)
        preds = model.predict(X)
        rmse = math.sqrt(sum((yi - float(pi)) ** 2 for yi, pi in zip(y, preds)) / len(y))
        return "lightgbm+ridge_harmonico", round(rmse, 4)

    return "ridge_harmonico_puro", None


def compute_error_metrics(errors: List[float]) -> Dict[str, float]:
    n = len(errors)
    if n == 0:
        return {"mae": 0.0, "rmse": 0.0, "bias": 0.0}
    mae = sum(abs(e) for e in errors) / n
    rmse = math.sqrt(sum(e * e for e in errors) / n)
    bias = sum(errors) / n
    return {"mae": round(mae, 3), "rmse": round(rmse, 3), "bias": round(bias, 3)}


def train_and_export(dataset: Dict[str, Any], output_path: Path, version: str) -> Dict[str, Any]:
    rows = [
        r
        for r in dataset.get("registros", [])
        if r.get("errosResiduais") is not None and r.get("previsaoMacro") is not None
    ]

    if len(rows) < 3:
        raise ValueError(f"Dataset insuficiente para treinamento MOS (apenas {len(rows)} amostras pareadas; mínimo 3).")

    n = len(rows)
    confidence = min(1.0, n / (n + SHRINKAGE_PRIOR_K))

    sins = [float(r["features"]["hourSin"]) for r in rows]
    coss = [float(r["features"]["hourCos"]) for r in rows]

    err_temp = [float(r["errosResiduais"]["temperatura"]) for r in rows]
    err_hum = [float(r["errosResiduais"]["umidade"]) for r in rows]
    err_wind = [float(r["errosResiduais"]["vento"]) for r in rows]

    w_temp = fit_centered_ridge_harmonic(sins, coss, err_temp, confidence, 6.0)
    w_hum = fit_centered_ridge_harmonic(sins, coss, err_hum, confidence, 25.0)
    w_wind = fit_centered_ridge_harmonic(sins, coss, err_wind, confidence, 15.0)

    sum_obs_rain = 0.0
    sum_macro_rain = 0.0
    for r in rows:
        obs_r = float(r["observado"]["precipitacaoMm"])
        mac_r = float(r["previsaoMacro"]["precipitacaoPrevistaMm"])
        if mac_r >= 0.1 or obs_r >= 0.1:
            sum_obs_rain += obs_r
            sum_macro_rain += mac_r

    if sum_macro_rain > 0.5:
        raw_ratio = (sum_obs_rain + 1.0) / (sum_macro_rain + 1.0)
        rain_scale = round(clamp(1.0 + confidence * (raw_ratio - 1.0), 0.5, 2.0), 3)
    else:
        rain_scale = 1.0

    # Avaliação antes vs. depois nos dados de treinamento
    after_temp: List[float] = []
    after_hum: List[float] = []
    after_wind: List[float] = []
    X_features: List[List[float]] = []

    for r, s, c in zip(rows, sins, coss):
        X_features.append([s, c, float(r["previsaoMacro"]["temperaturaPrevista"]), float(r["previsaoMacro"]["umidadePrevista"])])

        corr_t = clamp(w_temp["intercept"] + w_temp["hourSinWeight"] * s + w_temp["hourCosWeight"] * c, -6.0, 6.0)
        corr_h = clamp(w_hum["intercept"] + w_hum["hourSinWeight"] * s + w_hum["hourCosWeight"] * c, -25.0, 25.0)
        corr_w = clamp(w_wind["intercept"] + w_wind["hourSinWeight"] * s + w_wind["hourCosWeight"] * c, -15.0, 15.0)

        after_temp.append(float(r["observado"]["temperaturaAr"]) - (float(r["previsaoMacro"]["temperaturaPrevista"]) + corr_t))
        after_hum.append(float(r["observado"]["umidadeRelativa"]) - clamp(float(r["previsaoMacro"]["umidadePrevista"]) + corr_h, 5.0, 100.0))
        after_wind.append(float(r["observado"]["velocidadeVento"]) - max(0.0, float(r["previsaoMacro"]["velocidadeVentoPrevista"]) + corr_w))

    engine_name, gbdt_rmse = evaluate_gbdt_reference(X_features, err_temp)

    estacao_meta = dataset.get("estacao") or {}
    artifact: Dict[str, Any] = {
        "version": version,
        "trainedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "estacaoId": estacao_meta.get("id"),
        "amostrasTreinamento": n,
        "origemDataset": dataset.get("origemDataset", "REAL_DATASET"),
        "engine": engine_name,
        "temperatura": w_temp,
        "umidade": w_hum,
        "vento": w_wind,
        "precipitacao": {"fatorEscalaUmido": rain_scale},
        "metricas": {
            "temperatura": {
                "antes": compute_error_metrics(err_temp),
                "depois": compute_error_metrics(after_temp),
            },
            "umidade": {
                "antes": compute_error_metrics(err_hum),
                "depois": compute_error_metrics(after_hum),
            },
            "vento": {
                "antes": compute_error_metrics(err_wind),
                "depois": compute_error_metrics(after_wind),
            },
        },
    }

    if gbdt_rmse is not None:
        artifact["metricas"]["gbdtTemperaturaReferenciaRmse"] = gbdt_rmse

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(artifact, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return artifact


def main() -> None:
    parser = argparse.ArgumentParser(description="Treina modelo MOS hiperlocal e exporta artefato JSON.")
    parser.add_argument("--input", type=str, help="Caminho para JSON exportado de /v1/telemetry/station/:id/dataset")
    parser.add_argument("--output", type=str, default="models/mos_model_v1.json", help="Caminho de saída do artefato JSON")
    parser.add_argument("--version", type=str, default="v1.0.0", help="Versão do artefato MOS")
    parser.add_argument("--synthetic", action="store_true", help="Gera dataset sintético realista de demonstração")
    parser.add_argument("--hours", type=int, default=168, help="Horas sintéticas a gerar quando --synthetic for usado")
    args = parser.parse_args()

    if args.synthetic:
        dataset = generate_synthetic_dataset(hours=args.hours)
    elif args.input:
        input_path = Path(args.input)
        dataset = json.loads(input_path.read_text(encoding="utf-8"))
        dataset.setdefault("origemDataset", "REAL_DATASET")
    else:
        raise SystemExit("Erro: informe --input <arquivo.json> ou --synthetic.")

    output_path = Path(args.output)
    artifact = train_and_export(dataset, output_path, args.version)

    print(f"Artefato MOS exportado com sucesso: {output_path}")
    print(f"Engine: {artifact['engine']} | Amostras: {artifact['amostrasTreinamento']} | Origem: {artifact['origemDataset']}")
    print("Métricas Temperatura (Antes -> Depois):", artifact["metricas"]["temperatura"])
    print("Métricas Umidade (Antes -> Depois):", artifact["metricas"]["umidade"])
    print("Métricas Vento (Antes -> Depois):", artifact["metricas"]["vento"])


if __name__ == "__main__":
    main()
