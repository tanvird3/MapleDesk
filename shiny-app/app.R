# app.R
# MapleDesk TSX — Canadian Day Trading Signal Shiny App
# Ready to deploy to Posit Connect / RStudio Connect

suppressPackageStartupMessages({
  library(shiny)
  library(bslib)
  library(dplyr)
  library(DT)
  library(plotly)
  library(scales)
})

source("R/data_feed.R")
source("R/indicators.R")
source("R/strategy.R")

DEFAULT_TICKERS <- c(
  "RY.TO",
  "TD.TO",
  "BNS.TO",
  "BMO.TO",
  "CM.TO",
  "SHOP.TO",
  "CSU.TO",
  "CNQ.TO",
  "SU.TO",
  "ENB.TO",
  "TRP.TO",
  "CP.TO",
  "CNR.TO",
  "ATD.TO",
  "DOL.TO",
  "BCE.TO",
  "T.TO",
  "AEM.TO",
  "ABX.TO",
  "XIU.TO"
)

app_theme <- bs_theme(
  version = 5,
  bootswatch = "darkly",
  bg = "#0B1016",
  fg = "#E2E8F0",
  primary = "#10B981",
  secondary = "#334155",
  base_font = font_google("Public Sans"),
  heading_font = font_google("Plus Jakarta Sans"),
  code_font = font_google("IBM Plex Mono")
)

ui <- page_navbar(
  title = "MapleDesk TSX",
  theme = app_theme,
  fillable = FALSE,
  sidebar = sidebar(
    width = 300,
    title = "Strategy Controls",
    selectInput(
      "interval", "Bar Interval",
      choices = c("5 Minute (Intraday)" = "5m", "15 Minute (Swing Intraday)" = "15m", "Daily (Context)" = "1d"),
      selected = "5m"
    ),
    selectizeInput(
      "tickers", "TSX Watchlist (.TO)",
      choices = sort(unique(c(TSX_UNIVERSE$symbol, DEFAULT_TICKERS))),
      selected = DEFAULT_TICKERS,
      multiple = TRUE
    ),
    numericInput("capital_cad", "Account Capital (CAD)", value = DEFAULT_CONFIG$capital_cad, min = 1000, step = 5000),
    sliderInput("risk_pct", "Max Risk per Trade (%)", min = 0.25, max = 3.0, value = DEFAULT_CONFIG$risk_per_trade_pct, step = 0.25),
    sliderInput("atr_stop", "ATR Stop Multiplier", min = 0.75, max = 3.0, value = DEFAULT_CONFIG$atr_stop_mult, step = 0.25),
    sliderInput("tp1_r", "Target 1 (R-Multiple)", min = 1.0, max = 3.5, value = DEFAULT_CONFIG$tp1_r_mult, step = 0.25),
    sliderInput("min_rvol", "Min Relative Volume (x)", min = 0.8, max = 2.5, value = DEFAULT_CONFIG$min_rvol, step = 0.1),
    checkboxInput("allow_short", "Allow Short Signals", value = DEFAULT_CONFIG$allow_short),
    actionButton("refresh_btn", "Refresh TSX Signals", class = "btn-success w-100 mt-2"),
    hr(),
    helpText("Auto-refreshes every ", DEFAULT_CONFIG$refresh_seconds, "s when active."),
    textOutput("session_clock")
  ),

  nav_panel(
    "Signals",
    layout_columns(
      col_widths = c(3, 3, 3, 3),
      value_box("TSX Session Phase", textOutput("phase_box"), showcase = icon("clock")),
      value_box("Buy Signals", textOutput("buy_count_box"), theme = "success"),
      value_box("Sell Signals", textOutput("sell_count_box"), theme = "danger"),
      value_box("Data Feed", textOutput("feed_status_box"), theme = "secondary")
    ),
    card(
      card_header("Live TSX Signal Screener (Click a row to inspect chart & plan)"),
      DTOutput("signals_table")
    ),
    layout_columns(
      col_widths = c(8, 4),
      card(
        card_header(
          class = "d-flex flex-wrap align-items-center justify-content-between gap-2",
          span(textOutput("chart_title", inline = TRUE)),
          div(
            style = "min-width: 240px;",
            selectInput("chart_symbol", label = NULL, choices = NULL, width = "100%")
          )
        ),
        plotlyOutput("candle_plot", height = "460px")
      ),
      card(
        card_header("Execution Plan & Timing"),
        uiOutput("trade_plan_card")
      )
    )
  ),

  nav_panel(
    "Full Strategy",
    layout_columns(
      col_widths = c(6, 6),
      card(
        card_header("01. TSX Intraday Timing Windows (Eastern Time)"),
        tags$ul(
          tags$li(tags$strong("09:30–09:45 ET (Avoid): "), "Opening spread expansion and institutional auction noise. Do not enter."),
          tags$li(tags$strong("09:45–11:30 ET (Prime Window): "), "Cleanest Opening Range Breakouts (ORB) & VWAP continuations."),
          tags$li(tags$strong("11:30–13:30 ET (Midday Caution): "), "Lower volume mean reversion. Reduce size or stand aside."),
          tags$li(tags$strong("13:30–15:45 ET (Power Hour): "), "Afternoon trend continuation aligned with VWAP."),
          tags$li(tags$strong(DEFAULT_CONFIG$hard_flatten_time, " ET (Hard Flatten): "), "Close all intraday positions. Zero overnight gap risk.")
        )
      ),
      card(
        card_header("02. Multi-Factor Scoring Rules (-100 to +100)"),
        tags$ul(
          tags$li(tags$strong("VWAP Alignment (±25 pts): "), "Price above/below session VWAP."),
          tags$li(tags$strong("EMA Trend Stack (±20 pts): "), "EMA ", DEFAULT_CONFIG$ema_fast, " vs EMA ", DEFAULT_CONFIG$ema_slow, " relative to EMA ", DEFAULT_CONFIG$ema_trend, "."),
          tags$li(tags$strong("RSI Momentum (±15 pts): "), "Wilder RSI(", DEFAULT_CONFIG$rsi_period, ") trend & exhaustion."),
          tags$li(tags$strong("MACD Impulse (±15 pts): "), "Histogram polarity & expansion."),
          tags$li(tags$strong("Opening Range Breakout (±15 pts): "), "Decisive close beyond ", DEFAULT_CONFIG$orb_minutes, "-min ORB high/low."),
          tags$li(tags$strong("Relative Volume (±10 pts): "), "RVOL confirmation >= ", DEFAULT_CONFIG$min_rvol, "x average.")
        )
      )
    ),
    card(
      card_header("03. Risk & Position Sizing Discipline"),
      p("Risk a fixed percentage of equity per trade (default ", DEFAULT_CONFIG$risk_per_trade_pct,
        "%). Stop-loss distance is dynamically scaled to ", DEFAULT_CONFIG$atr_stop_mult,
        "x ATR(14). Scale out 50% at ", DEFAULT_CONFIG$tp1_r_mult,
        "R and move stop to breakeven. Trail remainder toward ", DEFAULT_CONFIG$tp2_r_mult, "R.")
    )
  ),

  nav_panel(
    "RStudio Connect",
    card(
      card_header("Deploy to Posit Connect / RStudio Connect"),
      tags$ol(
        tags$li("Install packages locally: ", tags$code("install.packages(c('shiny','bslib','httr2','jsonlite','TTR','dplyr','tidyr','lubridate','plotly','DT','scales','zoo','rsconnect'))")),
        tags$li("Set environment variables ", tags$code("CONNECT_SERVER"), " and ", tags$code("CONNECT_API_KEY"), " in ", tags$code("~/.Renviron"), "."),
        tags$li("Run ", tags$code("source('deploy.R')"), " to publish directly, or commit ", tags$code("manifest.json"), " for Git-backed Connect deployment.")
      )
    )
  )
)

server <- function(input, output, session) {
  auto_timer <- reactiveTimer(DEFAULT_CONFIG$refresh_seconds * 1000)

  active_config <- reactive({
    cfg <- DEFAULT_CONFIG
    cfg$capital_cad        <- as.numeric(input$capital_cad)
    cfg$risk_per_trade_pct <- as.numeric(input$risk_pct)
    cfg$atr_stop_mult      <- as.numeric(input$atr_stop)
    cfg$tp1_r_mult         <- as.numeric(input$tp1_r)
    cfg$min_rvol           <- as.numeric(input$min_rvol)
    cfg$allow_short        <- isTRUE(input$allow_short)
    cfg
  })

  market_scan <- reactive({
    input$refresh_btn
    auto_timer()
    syms <- req(input$tickers)
    interval <- input$interval
    cfg <- active_config()

    results <- lapply(syms, function(sym) {
      bars <- get_tsx_bars(sym, interval = interval)
      evaluate_ticker(sym, bars, interval = interval, cfg = cfg)
    })
    names(results) <- syms
    results
  })

  summary_df <- reactive({
    dplyr::bind_rows(lapply(market_scan(), function(x) x[["summary"]])) |>
      dplyr::arrange(dplyr::desc(abs(Score)))
  })

  output$session_clock <- renderText({
    paste("Toronto:", format(Sys.time(), "%H:%M:%S %Z", tz = "America/Toronto"))
  })

  output$phase_box <- renderText({ get_tsx_phase() })
  output$buy_count_box <- renderText({ sum(summary_df()$Signal %in% c("Buy", "Strong Buy")) })
  output$sell_count_box <- renderText({ sum(summary_df()$Signal %in% c("Sell", "Strong Sell")) })
  output$feed_status_box <- renderText({
    srcs <- unique(summary_df()$Source)
    if (all(srcs == "live")) "Yahoo Finance Live" else if (any(srcs == "live")) "Mixed Live/Fallback" else "Fallback Demo"
  })

  output$signals_table <- renderDT({
    df <- summary_df()
    datatable(
      df,
      selection = list(mode = "single", selected = 1),
      rownames = FALSE,
      options = list(pageLength = 12, scrollX = TRUE, order = list(list(4, "desc")))
    ) |>
      formatCurrency(c("Price", "Entry", "StopLoss", "Target1", "Target2", "RiskCAD", "VWAP"), currency = "$") |>
      formatStyle(
        "Signal",
        color = styleEqual(
          c("Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"),
          c("#10B981", "#34D399", "#94A3B8", "#F87171", "#EF4444")
        ),
        fontWeight = "600"
      )
  })

  observe({
    df <- summary_df()
    req(nrow(df) > 0)
    make_choices <- function(sub) {
      if (nrow(sub) == 0) return(NULL)
      stats::setNames(
        sub$Symbol,
        sprintf("%s — %s (%+d)", sub$Symbol, sub$Signal, sub$Score)
      )
    }
    buys  <- make_choices(df |> dplyr::filter(Signal %in% c("Strong Buy", "Buy")) |> dplyr::arrange(dplyr::desc(Score)))
    sells <- make_choices(df |> dplyr::filter(Signal %in% c("Strong Sell", "Sell")) |> dplyr::arrange(Score))
    holds <- make_choices(df |> dplyr::filter(Signal == "Hold") |> dplyr::arrange(dplyr::desc(abs(Score))))
    grouped <- Filter(Negate(is.null), list("Buy Signals" = buys, "Sell Signals" = sells, "Hold / Watch" = holds))
    cur <- isolate(input$chart_symbol)
    sel <- if (!is.null(cur) && cur %in% df$Symbol) cur else df$Symbol[1]
    updateSelectInput(session, "chart_symbol", choices = grouped, selected = sel)
  })

  observeEvent(input$signals_table_rows_selected, {
    df <- summary_df()
    sel <- input$signals_table_rows_selected
    if (length(sel) == 1 && sel <= nrow(df)) {
      updateSelectInput(session, "chart_symbol", selected = df$Symbol[sel])
    }
  })

  selected_symbol <- reactive({
    df <- summary_df()
    req(nrow(df) > 0)
    pick <- input$chart_symbol
    if (!is.null(pick) && pick %in% df$Symbol) pick else df$Symbol[1]
  })

  output$chart_title <- renderText({
    paste(selected_symbol(), "— Intraday Price, VWAP, EMA & Execution Levels")
  })

  output$candle_plot <- renderPlotly({
    sym <- req(selected_symbol())
    item <- market_scan()[[sym]]
    req(item)
    bars <- tail(item$bars, 90)
    plan <- item$summary

    p <- plot_ly(
      bars, x = ~label, type = "candlestick",
      open = ~open, high = ~high, low = ~low, close = ~close,
      name = sym,
      increasing = list(line = list(color = "#10B981")),
      decreasing = list(line = list(color = "#EF4444"))
    ) |>
      add_lines(y = ~vwap, name = "VWAP", line = list(color = "#F59E0B", width = 1.6)) |>
      add_lines(y = ~ema_fast, name = paste0("EMA ", DEFAULT_CONFIG$ema_fast), line = list(color = "#38BDF8", width = 1.2)) |>
      add_lines(y = ~ema_slow, name = paste0("EMA ", DEFAULT_CONFIG$ema_slow), line = list(color = "#A78BFA", width = 1.2)) |>
      layout(
        paper_bgcolor = "#0F172A",
        plot_bgcolor = "#0F172A",
        font = list(color = "#CBD5E1"),
        xaxis = list(title = "", rangeslider = list(visible = FALSE), gridcolor = "#1E293B"),
        yaxis = list(title = "Price (CAD)", gridcolor = "#1E293B"),
        shapes = list(
          list(type = "line", x0 = 0, x1 = 1, xref = "paper", y0 = plan$StopLoss, y1 = plan$StopLoss,
               line = list(color = "#EF4444", dash = "dash", width = 1.2)),
          list(type = "line", x0 = 0, x1 = 1, xref = "paper", y0 = plan$Target1, y1 = plan$Target1,
               line = list(color = "#10B981", dash = "dash", width = 1.2))
        )
      )
    p
  })

  output$trade_plan_card <- renderUI({
    sym <- req(selected_symbol())
    plan <- market_scan()[[sym]]$summary
    tagList(
      h4(plan$Signal, " — ", plan$Symbol),
      p(tags$strong("Action: "), plan$Action),
      p(tags$strong("Conviction Score: "), plan$Score, " / 100"),
      hr(),
      p(tags$strong("Entry: "), dollar(plan$Entry)),
      p(tags$strong("Stop Loss: "), dollar(plan$StopLoss)),
      p(tags$strong("Target 1: "), dollar(plan$Target1)),
      p(tags$strong("Target 2: "), dollar(plan$Target2)),
      p(tags$strong("Suggested Shares: "), plan$Shares),
      p(tags$strong("Max Risk (CAD): "), dollar(plan$RiskCAD)),
      hr(),
      p(tags$strong("Entry Window: "), plan$When),
      p(tags$strong("Hard Exit: "), DEFAULT_CONFIG$hard_flatten_time, " ET")
    )
  })
}

shinyApp(ui = ui, server = server)
