<?php

use App\Http\Controllers\Admin\ChapterController as AdminChapterController;
use App\Http\Controllers\Admin\DashboardController;
use App\Http\Controllers\Admin\MediaController as AdminMediaController;
use App\Http\Controllers\Admin\NovelController as AdminNovelController;
use App\Http\Controllers\Admin\PostController as AdminPostController;
use App\Http\Controllers\Admin\ProjectController as AdminProjectController;
use App\Http\Controllers\Admin\SiteSettingController as AdminSiteSettingController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\Public\CategoryController;
use App\Http\Controllers\Public\NovelController;
use App\Http\Controllers\Public\PostController;
use App\Http\Controllers\Public\ProjectController;
use App\Http\Controllers\Public\SiteSettingController;
use App\Http\Controllers\Public\TagController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Health Check
|--------------------------------------------------------------------------
*/

Route::get('up', fn () => response()->json(['status' => 'ok']));

/*
|--------------------------------------------------------------------------
| Public Routes
|--------------------------------------------------------------------------
*/

Route::middleware('throttle:api')->group(function () {
    Route::get('site-settings', [SiteSettingController::class, 'index']);

    Route::get('posts', [PostController::class, 'index']);
    Route::get('posts/{slug}', [PostController::class, 'show']);

    Route::get('projects', [ProjectController::class, 'index']);
    Route::get('projects/{slug}', [ProjectController::class, 'show']);

    Route::get('novels', [NovelController::class, 'index']);
    Route::get('novels/{slug}', [NovelController::class, 'show']);
    Route::get('novels/{novelSlug}/chapters/{chapterNumber}', [NovelController::class, 'chapter']);

    Route::get('categories', [CategoryController::class, 'index']);
    Route::get('tags', [TagController::class, 'index']);
});

/*
|--------------------------------------------------------------------------
| Auth Routes
|--------------------------------------------------------------------------
*/

Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:auth');

Route::middleware(['auth:sanctum', 'throttle:api'])->group(function () {
    Route::post('auth/logout', [AuthController::class, 'logout']);
    Route::get('auth/me', [AuthController::class, 'me']);
});

/*
|--------------------------------------------------------------------------
| Admin Routes (CMS)
|--------------------------------------------------------------------------
*/

Route::prefix('admin')->middleware(['auth:sanctum', 'admin', 'throttle:api'])->group(function () {
    // Dashboard
    Route::get('dashboard', [DashboardController::class, 'index']);

    // Posts
    Route::apiResource('posts', AdminPostController::class);

    // Projects
    Route::apiResource('projects', AdminProjectController::class);

    // Novels
    Route::apiResource('novels', AdminNovelController::class);

    // Chapters (nested under novels)
    Route::get('novels/{novel}/chapters', [AdminChapterController::class, 'index']);
    Route::post('novels/{novel}/chapters', [AdminChapterController::class, 'store']);
    Route::get('novels/{novel}/chapters/{chapter}', [AdminChapterController::class, 'show']);
    Route::put('novels/{novel}/chapters/{chapter}', [AdminChapterController::class, 'update']);
    Route::delete('novels/{novel}/chapters/{chapter}', [AdminChapterController::class, 'destroy']);

    // Media
    Route::get('media', [AdminMediaController::class, 'index']);
    Route::post('media/upload', [AdminMediaController::class, 'store']);
    Route::delete('media/{media}', [AdminMediaController::class, 'destroy']);

    // Site Settings
    Route::get('settings', [AdminSiteSettingController::class, 'index']);
    Route::put('settings', [AdminSiteSettingController::class, 'update']);
});
