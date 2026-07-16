<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Models\SiteSetting;
use App\Traits\CacheVersion;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;

class SiteSettingController extends Controller
{
    use CacheVersion;

    public function index(): JsonResponse
    {
        $cacheKey = $this->versionedKey('site_settings', 'all');

        return response()->json(
            Cache::remember($cacheKey, now()->addHours(6), function () {
                return ['data' => SiteSetting::pluck('value', 'key')];
            })
        );
    }
}
