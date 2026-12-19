FROM rocker/shiny:4.4.1

RUN apt-get update && apt-get install -y --no-install-recommends \
    libcurl4-openssl-dev libssl-dev libxml2-dev libfontconfig1-dev \
    libharfbuzz-dev libfribidi-dev libfreetype6-dev libpng-dev \
    libtiff5-dev libjpeg-dev && \
    rm -rf /var/lib/apt/lists/*

RUN R -e "install.packages(c('shiny','bslib','httr2','jsonlite','TTR','dplyr','tidyr','tibble','lubridate','plotly','DT','scales','zoo'), repos='https://packagemanager.posit.co/cran/latest')"

COPY . /srv/shiny-server/mapledesk-tsx
EXPOSE 3838

CMD ["/usr/bin/shiny-server"]
