FROM php:8.3-fpm AS base

# Install runtime system dependencies (slim - no build tools)
RUN apt-get update && apt-get install -y --no-install-recommends \
    libpng-dev \
    libjpeg-dev \
    libfreetype6-dev \
    libonig-dev \
    libxml2-dev \
    libzip-dev \
    libpq-dev \
    nginx \
    supervisor \
    curl \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Configure and install PHP extensions
RUN docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install -j$(nproc) \
        pdo_mysql \
        mbstring \
        exif \
        pcntl \
        bcmath \
        gd \
        zip \
        opcache

# Install Redis extension via PECL
RUN pecl install redis \
    && docker-php-ext-enable redis

# Copy OPcache config
COPY ./deployment/prod/opcache.ini /usr/local/etc/php/conf.d/opcache.ini

# ----------------------------------------------------------------
# Build stage - install Composer dependencies
# ----------------------------------------------------------------
FROM base AS builder

# Install build tools needed for Composer
RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    unzip \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Install Composer
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www

# Copy only Composer files first for better layer caching
COPY backend/composer.json backend/composer.lock* /var/www/

# Install production dependencies
RUN composer install --no-dev --optimize-autoloader --no-interaction

# Copy application code
COPY backend/ /var/www/

# ----------------------------------------------------------------
# Production stage - minimal runtime image
# ----------------------------------------------------------------
FROM base AS production

WORKDIR /var/www

# Copy vendor and app code from builder
COPY --from=builder --chown=www-data:www-data /var/www /var/www

# Set permissions
RUN chown -R www-data:www-data /var/www/storage /var/www/bootstrap/cache \
    && chmod -R 775 /var/www/storage /var/www/bootstrap/cache

# Copy nginx config
COPY deployment/prod/nginx.conf /etc/nginx/sites-enabled/default

# Copy supervisor config
COPY deployment/prod/supervisor.conf /etc/supervisor/conf.d/app.conf

# Use supervisor as the entrypoint to manage nginx + php-fpm + queue workers
EXPOSE 80

CMD ["/usr/bin/supervisord", "-c", "/etc/supervisor/supervisord.conf"]
