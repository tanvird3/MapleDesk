# R/data_feed.R
# Live Canadian TSX / TSXV market data loader for MapleDesk Shiny
# Uses Yahoo Finance v8 chart JSON API via httr2 with graceful fallback

suppressPackageStartupMessages({
  library(httr2)
  library(jsonlite)
  library(dplyr)
  library(lubridate)
})

TSX_UNIVERSE <- tibble::tribble(
  ~symbol,  ~name,                           ~sector,       ~base_price,
  "RY.TO",  "Royal Bank of Canada",          "Financials",  176.40,
  "TD.TO",  "Toronto-Dominion Bank",         "Financials",   82.15,
  "BNS.TO", "Bank of Nova Scotia",           "Financials",   74.60,
  "BMO.TO", "Bank of Montreal",              "Financials",  138.90,
  "CM.TO",  "CIBC",                          "Financials",   89.25,
  "SHOP.TO","Shopify Inc.",                  "Technology",  152.80,
  "CSU.TO", "Constellation Software",        "Technology", 4480.00,
  "CNQ.TO", "Canadian Natural Resources",    "Energy",       46.85,
  "SU.TO",  "Suncor Energy Inc.",            "Energy",       53.40,
  "ENB.TO", "Enbridge Inc.",                 "Energy",       60.15,
  "TRP.TO", "TC Energy Corp.",               "Energy",       67.30,
  "CP.TO",  "Canadian Pacific Kansas City",  "Industrials", 109.75,
  "CNR.TO", "Canadian National Railway",     "Industrials", 149.20,
  "ATD.TO", "Alimentation Couche-Tard",      "Consumer",     77.90,
  "DOL.TO", "Dollarama Inc.",                "Consumer",    144.60,
  "BCE.TO", "BCE Inc.",                      "Telecom",      34.80,
  "T.TO",   "TELUS Corporation",             "Telecom",      21.45,
  "AEM.TO", "Agnico Eagle Mines",            "Materials",   118.50,
  "ABX.TO", "Barrick Gold Corp.",            "Materials",    24.90,
  "XIU.TO", "iShares S&P/TSX 60 ETF",        "ETF",          39.20
)

fetch_yahoo_bars <- function(symbol, interval = "5m") {
  range_param <- switch(interval,
    "5m"  = "5d",
    "15m" = "10d",
    "1d"  = "6mo",
    "5d"
  )

  url <- sprintf(
    "https://query1.finance.yahoo.com/v8/finance/chart/%s?interval=%s&range=%s&includePrePost=false",
    utils::URLencode(symbol, reserved = TRUE),
    interval,
    range_param
  )

  tryCatch({
    resp <- request(url) |>
      req_headers("User-Agent" = "Mozilla/5.0 (PositConnect; MapleDesk-TSX)") |>
      req_timeout(8) |>
      req_perform()

    payload <- resp_body_json(resp, simplifyVector = TRUE)
    result <- payload$chart$result
    if (is.null(result) || length(result) == 0) return(NULL)

    ts <- result$timestamp[[1]]
    quote <- result$indicators$quote[[1]]
    if (is.null(ts) || is.null(quote$close)) return(NULL)

    dt <- as.POSIXct(ts, origin = "1970-01-01", tz = "America/Toronto")
    df <- tibble::tibble(
      timestamp    = dt,
      session_date = format(dt, "%Y-%m-%d"),
      label        = if (interval == "1d") format(dt, "%b %d") else format(dt, "%b %d %H:%M"),
      open         = as.numeric(quote$open[[1]]),
      high         = as.numeric(quote$high[[1]]),
      low          = as.numeric(quote$low[[1]]),
      close        = as.numeric(quote$close[[1]]),
      volume       = as.numeric(quote$volume[[1]])
    ) |>
      dplyr::filter(!is.na(open), !is.na(high), !is.na(low), !is.na(close)) |>
      dplyr::mutate(volume = ifelse(is.na(volume) | volume <= 0, 1000, volume))

    if (nrow(df) < 30) return(NULL)
    attr(df, "source") <- "live"
    df
  }, error = function(e) {
    NULL
  })
}

# Deterministic synthetic fallback if egress to Yahoo Finance is restricted
generate_fallback_bars <- function(symbol, base_price = 50, interval = "5m") {
  seed <- sum(utf8ToInt(symbol))
  set.seed(seed)
  n <- if (interval == "1d") 90 else 120
  step_sec <- switch(interval, "5m" = 300, "15m" = 900, "1d" = 86400, 300)
  end_time <- Sys.time()
  ts <- seq(from = end_time - n * step_sec, to = end_time, length.out = n)
  dt <- as.POSIXct(ts, tz = "America/Toronto")

  drift <- ((seed %% 7) - 3) * 0.00025
  vol <- 0.0035
  rets <- rnorm(n, mean = drift, sd = vol)
  closes <- base_price * cumprod(1 + rets)
  opens <- dplyr::lag(closes, default = base_price)
  spreads <- abs(rnorm(n, mean = vol * 0.65, sd = vol * 0.25)) * closes
  highs <- pmax(opens, closes) + spreads
  lows <- pmin(opens, closes) - spreads
  vols <- round(runif(n, 35000, 220000))

  df <- tibble::tibble(
    timestamp    = dt,
    session_date = format(dt, "%Y-%m-%d"),
    label        = if (interval == "1d") format(dt, "%b %d") else format(dt, "%b %d %H:%M"),
    open         = round(opens, 2),
    high         = round(highs, 2),
    low          = round(lows, 2),
    close        = round(closes, 2),
    volume       = vols
  )
  attr(df, "source") <- "fallback"
  df
}

get_tsx_bars <- function(symbol, interval = "5m") {
  live <- fetch_yahoo_bars(symbol, interval = interval)
  if (!is.null(live)) return(live)
  meta <- TSX_UNIVERSE |> dplyr::filter(symbol == !!symbol)
  bp <- if (nrow(meta) > 0) meta$base_price[1] else 40.0
  generate_fallback_bars(symbol, base_price = bp, interval = interval)
}
