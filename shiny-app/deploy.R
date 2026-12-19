# deploy.R
# One-command deployment to Posit Connect / RStudio Connect
# Reads credentials strictly from environment variables (never hardcode keys)

if (!requireNamespace("rsconnect", quietly = TRUE)) {
  install.packages("rsconnect")
}

# Option A: Generate manifest.json for Git-backed Connect deployment
rsconnect::writeManifest(
  appDir = ".",
  appPrimaryDoc = "app.R",
  appMode = "shiny",
  verbose = TRUE
)
message("manifest.json updated successfully.")

# Option B: Direct push to RStudio Connect / Posit Connect
connect_server  <- Sys.getenv("CONNECT_SERVER", unset = "")
connect_api_key <- Sys.getenv("CONNECT_API_KEY", unset = "")
connect_account <- Sys.getenv("CONNECT_ACCOUNT", unset = "quant")

if (nzchar(connect_server) && nzchar(connect_api_key)) {
  rsconnect::connectApiUser(
    server  = connect_server,
    account = connect_account,
    apiKey  = connect_api_key
  )

  rsconnect::deployApp(
    appDir  = ".",
    appName = "mapledesk-tsx-daytrader",
    appTitle = "MapleDesk TSX Day Trading Signals",
    forceUpdate = TRUE,
    launch.browser = FALSE
  )
} else {
  message("To deploy directly, set CONNECT_SERVER and CONNECT_API_KEY in ~/.Renviron and re-run deploy.R.")
}
