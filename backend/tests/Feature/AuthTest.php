<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AuthTest extends TestCase
{
    /**
     * Login with valid credentials returns a 200 status,
     * and the response contains both a user resource and a plain-text token.
     */
    public function test_login_with_valid_credentials_returns_200_with_user_and_token(): void
    {
        $user = User::factory()->create([
            'email' => 'admin@example.com',
            'password' => 'secret123',
        ]);

        $response = $this->postJson('/api/auth/login', [
            'email' => 'admin@example.com',
            'password' => 'secret123',
        ]);

        $response->assertStatus(200);
        $response->assertJsonPath('data.user.id', $user->id);
        $response->assertJsonPath('data.user.name', $user->name);
        $response->assertJsonPath('data.user.email', $user->email);

        // The token must be present and non-empty
        $token = $response->json('data.token');
        $this->assertIsString($token);
        $this->assertNotEmpty($token);
    }

    /**
     * Login with an incorrect password must return 401.
     */
    public function test_login_with_invalid_credentials_returns_401(): void
    {
        $user = User::factory()->create([
            'email' => 'user@example.com',
            'password' => 'correct-password',
        ]);

        $response = $this->postJson('/api/auth/login', [
            'email' => 'user@example.com',
            'password' => 'wrong-password',
        ]);

        $response->assertStatus(401);
        $response->assertJson(['message' => 'Invalid credentials']);
    }

    /**
     * Missing required fields (email, password) must produce a 422
     * validation error response.
     */
    public function test_login_with_missing_fields_returns_422(): void
    {
        // Missing both fields
        $response = $this->postJson('/api/auth/login', []);

        $response->assertStatus(422);
        $response->assertJsonValidationErrors(['email', 'password']);

        // Missing password only
        $response = $this->postJson('/api/auth/login', [
            'email' => 'someone@example.com',
        ]);

        $response->assertStatus(422);
        $response->assertJsonValidationErrors(['password']);

        // Missing email only
        $response = $this->postJson('/api/auth/login', [
            'password' => 'secret',
        ]);

        $response->assertStatus(422);
        $response->assertJsonValidationErrors(['email']);
    }

    /**
     * An authenticated user can log out, which deletes their current
     * access token and returns 200.
     */
    public function test_logout_when_authenticated_returns_200(): void
    {
        $user = User::factory()->create();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/auth/logout');

        $response->assertStatus(200);
        $response->assertJson(['message' => 'Logged out']);

        // The current access token should be deleted from the database.
        $this->assertDatabaseMissing('personal_access_tokens', [
            'tokenable_type' => User::class,
            'tokenable_id' => $user->id,
        ]);
    }

    /**
     * Accessing the logout endpoint without authentication must return 401.
     */
    public function test_logout_when_not_authenticated_returns_401(): void
    {
        $response = $this->postJson('/api/auth/logout');

        $response->assertStatus(401);
    }

    /**
     * The /me endpoint returns the authenticated user's data.
     */
    public function test_me_endpoint_when_authenticated_returns_200_with_user_data(): void
    {
        $user = User::factory()->create([
            'name' => 'Jane Doe',
            'email' => 'jane@example.com',
        ]);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/auth/me');

        $response->assertStatus(200);
        $response->assertJson([
            'data' => [
                'id' => $user->id,
                'name' => 'Jane Doe',
                'email' => 'jane@example.com',
            ],
        ]);

        // The response must not expose sensitive fields.
        $response->assertJsonMissing(['password']);
        $response->assertJsonMissing(['remember_token']);
    }

    /**
     * Accessing the /me endpoint without authentication must return 401.
     */
    public function test_me_endpoint_when_not_authenticated_returns_401(): void
    {
        $response = $this->getJson('/api/auth/me');

        $response->assertStatus(401);
    }

    /**
     * The login endpoint is rate-limited to 5 attempts per minute per IP.
     * After 5 attempts the sixth request must return 429.
     */
    public function test_login_rate_limiting_returns_429_after_5_attempts(): void
    {
        // Flush the cache so previous tests do not pollute the rate-limiter state.
        Cache::flush();

        $payload = [
            'email' => 'test@example.com',
            'password' => 'password',
        ];

        // The first 5 requests are allowed (they may fail with 401, but not 429).
        for ($i = 0; $i < 5; $i++) {
            $response = $this->postJson('/api/auth/login', $payload);
            $this->assertNotEquals(
                429,
                $response->status(),
                'Attempt '.($i + 1).' should not be rate-limited yet.'
            );
        }

        // The 6th request exceeds the limit and should be blocked.
        $response = $this->postJson('/api/auth/login', $payload);
        $response->assertStatus(429);
    }
}
