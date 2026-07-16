<?php

namespace App\Traits;

use Illuminate\Support\Facades\Cache;

/**
 * Cache version invalidation — works with any cache driver.
 *
 * Instead of Cache::flush() (which nukes rate limiter state and everything else),
 * we version each resource's cache keys. Incrementing the version makes all old
 * keys miss naturally, avoiding the need for pattern-based or tag-based flushing.
 *
 * Usage:
 *   // Reading — version is embedded in the key
 *   $cacheKey = $this->versionedKey("posts.list.{$hash}");
 *   $data = Cache::remember($cacheKey, $ttl, fn () => ...);
 *
 *   // Writing — bump the version to invalidate all keys for that resource
 *   $this->clearCache('posts');
 */
trait CacheVersion
{
    /**
     * Build a versioned cache key for the given resource type.
     */
    protected function versionedKey(string $resource, string $suffix): string
    {
        $version = Cache::get("cache_version:{$resource}", 1);

        return "{$resource}.v{$version}.{$suffix}";
    }

    /**
     * Invalidate all cache entries for a resource by bumping its version.
     */
    protected function clearCache(string $resource): void
    {
        Cache::increment("cache_version:{$resource}");
    }
}
