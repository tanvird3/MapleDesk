# R/indicators.R
# Technical indicator pipeline matching MapleDesk TSX strategy engine

suppressPackageStartupMessages({
  library(TTR)
  library(dplyr)
  library(zoo)
})

add_technical_indicators <- function(df, interval = "5m", cfg) {
  n <- nrow(df)
  tp <- (df$high + df$low + df$close) / 3

  # Session VWAP + 1-sigma bands (resets daily for intraday bars)
  if (interval != "1d") {
    df <- df |>
      dplyr::group_by(session_date) |>
      dplyr::mutate(
        .tp        = (high + low + close) / 3,
        .cum_pv    = cumsum(.tp * volume),
        .cum_v     = cumsum(volume),
        .cum_p2v   = cumsum((.tp^2) * volume),
        vwap       = .cum_pv / pmax(.cum_v, 1),
        .var       = pmax(0, .cum_p2v / pmax(.cum_v, 1) - vwap^2),
        vwap_upper = vwap + sqrt(.var),
        vwap_lower = vwap - sqrt(.var),
        .bar_in_day = dplyr::row_number()
      ) |>
      dplyr::ungroup()

    orb_bars <- max(1L, round(cfg$orb_minutes / ifelse(interval == "5m", 5, 15)))
    orb_tbl <- df |>
      dplyr::filter(.bar_in_day <= orb_bars) |>
      dplyr::group_by(session_date) |>
      dplyr::summarise(
        orb_high = max(high, na.rm = TRUE),
        orb_low  = min(low, na.rm = TRUE),
        .groups  = "drop"
      )
    df <- df |>
      dplyr::left_join(orb_tbl, by = "session_date") |>
      dplyr::mutate(
        orb_high = ifelse(.bar_in_day >= orb_bars, orb_high, NA_real_),
        orb_low  = ifelse(.bar_in_day >= orb_bars, orb_low, NA_real_)
      ) |>
      dplyr::select(-dplyr::starts_with("."))
  } else {
    df <- df |>
      dplyr::mutate(
        .tp = tp,
        vwap = zoo::rollapplyr(.tp * volume, 20, sum, partial = TRUE) /
               pmax(zoo::rollapplyr(volume, 20, sum, partial = TRUE), 1),
        vwap_upper = vwap * 1.015,
        vwap_lower = vwap * 0.985,
        orb_high = dplyr::lag(zoo::rollmaxr(high, 5, fill = NA), 1),
        orb_low  = dplyr::lag(zoo::rollapplyr(low, 5, min, fill = NA), 1)
      ) |>
      dplyr::select(-.tp)
  }

  # EMA stack
  df$ema_fast  <- if (n >= cfg$ema_fast)  TTR::EMA(df$close, n = cfg$ema_fast)  else rep(NA_real_, n)
  df$ema_slow  <- if (n >= cfg$ema_slow)  TTR::EMA(df$close, n = cfg$ema_slow)  else rep(NA_real_, n)
  df$ema_trend <- if (n >= cfg$ema_trend) TTR::EMA(df$close, n = cfg$ema_trend) else rep(NA_real_, n)

  # RSI (Wilder)
  df$rsi <- if (n > cfg$rsi_period) TTR::RSI(df$close, n = cfg$rsi_period) else rep(NA_real_, n)

  # MACD (12, 26, 9)
  if (n >= 35) {
    macd_mat <- TTR::MACD(df$close, nFast = 12, nSlow = 26, nSig = 9, maType = "EMA")
    df$macd        <- macd_mat[, "macd"]
    df$macd_signal <- macd_mat[, "signal"]
    df$macd_hist   <- df$macd - df$macd_signal
  } else {
    df$macd <- NA_real_; df$macd_signal <- NA_real_; df$macd_hist <- NA_real_
  }

  # ATR (14)
  if (n > cfg$atr_period) {
    hlc <- as.matrix(df[, c("high", "low", "close")])
    df$atr <- TTR::ATR(hlc, n = cfg$atr_period)[, "atr"]
  } else {
    df$atr <- df$close * 0.008
  }

  # Relative Volume (20-bar rolling baseline)
  avg_vol <- dplyr::lag(zoo::rollmeanr(df$volume, k = 20, fill = NA), 1)
  avg_vol <- ifelse(is.na(avg_vol) | avg_vol <= 0, mean(df$volume, na.rm = TRUE), avg_vol)
  df$rvol <- df$volume / pmax(avg_vol, 1)

  df
}
