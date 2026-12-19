# R/strategy.R
# Composite multi-factor scoring, exact entry/exit/timing plan & backtest engine

suppressPackageStartupMessages({
  library(dplyr)
  library(tibble)
})

DEFAULT_CONFIG <- list(
  capital_cad          = 50000,
  risk_per_trade_pct   = 1,
  ema_fast             = 9,
  ema_slow             = 21,
  ema_trend            = 50,
  rsi_period           = 14,
  rsi_oversold         = 32,
  rsi_overbought       = 68,
  atr_period           = 14,
  atr_stop_mult        = 1.5,
  tp1_r_mult           = 1.5,
  tp2_r_mult           = 2.5,
  min_rvol             = 1.2,
  buy_threshold        = 25,
  strong_buy_threshold = 55,
  sell_threshold       = -25,
  strong_sell_threshold= -55,
  orb_minutes          = 30,
  hard_flatten_time    = "15:45",
  refresh_seconds      = 60,
  allow_short          = TRUE
)

classify_signal <- function(score, cfg) {
  if (score >= cfg$strong_buy_threshold)  return("Strong Buy")
  if (score >= cfg$buy_threshold)         return("Buy")
  if (score <= cfg$strong_sell_threshold) return("Strong Sell")
  if (score <= cfg$sell_threshold)        return("Sell")
  "Hold"
}

score_snapshot <- function(row, prev_macd_hist, cfg) {
  score <- 0

  # 1. VWAP Bias (+/- 25)
  if (!is.na(row$vwap) && row$vwap > 0) {
    pct <- ((row$close - row$vwap) / row$vwap) * 100
    if (pct > 0.15) score <- score + ifelse(pct > 0.6, 25, 18)
    else if (pct < -0.15) score <- score - ifelse(pct < -0.6, 25, 18)
  }

  # 2. EMA Trend Stack (+/- 20)
  if (!is.na(row$ema_fast) && !is.na(row$ema_slow)) {
    above_trend <- is.na(row$ema_trend) || row$close > row$ema_trend
    below_trend <- is.na(row$ema_trend) || row$close < row$ema_trend
    if (row$ema_fast > row$ema_slow) score <- score + ifelse(above_trend, 20, 10)
    else if (row$ema_fast < row$ema_slow) score <- score - ifelse(below_trend, 20, 10)
  }

  # 3. RSI Momentum (+/- 15)
  if (!is.na(row$rsi)) {
    if (row$rsi <= cfg$rsi_oversold) score <- score + 15
    else if (row$rsi >= 52 && row$rsi < cfg$rsi_overbought) score <- score + 10
    else if (row$rsi >= cfg$rsi_overbought) score <- score - 15
    else if (row$rsi <= 48 && row$rsi > cfg$rsi_oversold) score <- score - 10
  }

  # 4. MACD Impulse (+/- 15)
  if (!is.na(row$macd_hist)) {
    rising  <- !is.na(prev_macd_hist) && row$macd_hist > prev_macd_hist
    falling <- !is.na(prev_macd_hist) && row$macd_hist < prev_macd_hist
    if (row$macd_hist > 0 && rising) score <- score + 15
    else if (row$macd_hist > 0) score <- score + 7
    else if (row$macd_hist < 0 && falling) score <- score - 15
    else if (row$macd_hist < 0) score <- score - 7
  }

  # 5. Opening Range Breakout (+/- 15)
  if (!is.na(row$orb_high) && !is.na(row$orb_low)) {
    if (row$close > row$orb_high) score <- score + 15
    else if (row$close < row$orb_low) score <- score - 15
  }

  # 6. Relative Volume Confirmation (+/- 10)
  if (!is.na(row$rvol) && row$rvol >= cfg$min_rvol) {
    if (score > 0) score <- score + 10
    else if (score < 0) score <- score - 10
  }

  as.integer(max(-100, min(100, round(score))))
}

evaluate_ticker <- function(symbol, df, interval, cfg) {
  source_flag <- attr(df, "source")
  if (is.null(source_flag)) source_flag <- "fallback"

  df <- add_technical_indicators(df, interval = interval, cfg = cfg)
  n <- nrow(df)
  last <- df[n, ]
  prev_macd <- if (n > 1) df$macd_hist[n - 1] else NA_real_

  score <- score_snapshot(last, prev_macd, cfg)
  signal <- classify_signal(score, cfg)

  atr_val <- ifelse(is.na(last$atr) || last$atr <= 0, last$close * 0.008, last$atr)
  risk_per_share <- max(atr_val * cfg$atr_stop_mult, last$close * 0.0025)
  max_risk_cad <- cfg$capital_cad * (cfg$risk_per_trade_pct / 100)
  shares <- min(
    floor(max_risk_cad / risk_per_share),
    floor((cfg$capital_cad * 0.35) / last$close)
  )

  is_buy  <- signal %in% c("Strong Buy", "Buy")
  is_sell <- signal %in% c("Strong Sell", "Sell")

  stop_loss <- if (is_sell) round(last$close + risk_per_share, 2) else round(last$close - risk_per_share, 2)
  target_1  <- if (is_sell) round(max(0.01, last$close - risk_per_share * cfg$tp1_r_mult), 2) else round(last$close + risk_per_share * cfg$tp1_r_mult, 2)
  target_2  <- if (is_sell) round(max(0.01, last$close - risk_per_share * cfg$tp2_r_mult), 2) else round(last$close + risk_per_share * cfg$tp2_r_mult, 2)

  action <- if (is_buy) "Buy Long" else if (is_sell && cfg$allow_short) "Sell Short" else "Stand Aside"
  timing <- if (interval == "1d") "09:45-10:15 ET open confirm" else "09:45-11:15 ET | 13:30-15:15 ET"

  prev_session_close <- {
    if (interval == "1d" && n > 1) df$close[n - 1]
    else {
      prior <- df |> dplyr::filter(session_date != last$session_date)
      if (nrow(prior) > 0) tail(prior$close, 1) else df$open[1]
    }
  }
  day_chg_pct <- round(((last$close - prev_session_close) / prev_session_close) * 100, 2)

  list(
    summary = tibble::tibble(
      Symbol      = symbol,
      Price       = round(last$close, 2),
      ChangePct   = day_chg_pct,
      Signal      = signal,
      Score       = score,
      Action      = action,
      Entry       = round(last$close, 2),
      StopLoss    = stop_loss,
      Target1     = target_1,
      Target2     = target_2,
      Shares      = ifelse(action == "Stand Aside", 0L, as.integer(max(0, shares))),
      RiskCAD     = ifelse(action == "Stand Aside", 0, round(shares * risk_per_share, 2)),
      RVOL        = round(ifelse(is.na(last$rvol), 1, last$rvol), 2),
      RSI         = round(ifelse(is.na(last$rsi), 50, last$rsi), 1),
      VWAP        = round(ifelse(is.na(last$vwap), last$close, last$vwap), 2),
      When        = timing,
      Source      = source_flag
    ),
    bars = df
  )
}

get_tsx_phase <- function(tz = "America/Toronto") {
  now <- as.POSIXlt(Sys.time(), tz = tz)
  mins <- now$hour * 60 + now$min
  wday <- now$wday
  if (wday %in% c(0, 6)) return("Closed (Weekend)")
  if (mins < 570) return("Pre-Market (Wait for 09:30 ET)")
  if (mins < 585) return("Opening Volatility (Avoid 09:30-09:45 ET)")
  if (mins < 690) return("Prime Momentum / ORB Window")
  if (mins < 810) return("Midday Chop (Reduce Size)")
  if (mins < 945) return("Power Hour Trend Window")
  if (mins < 960) return("Closing Auction (Flatten Positions)")
  "After Hours / Closed"
}
