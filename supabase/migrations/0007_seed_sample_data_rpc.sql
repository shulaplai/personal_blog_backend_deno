-- ============================================================================
-- Migration 0007: Sample Data Seed RPC
-- Creates an RPC function to seed sample data (posts, projects, novels, chapters)
-- Must be called after an admin user exists in public.users
-- ============================================================================

CREATE OR REPLACE FUNCTION public.seed_sample_data()
RETURNS JSON AS $$
DECLARE
    admin_id UUID;
    tech_category_id BIGINT;
    life_category_id BIGINT;
    laravel_tag_id BIGINT;
    php_tag_id BIGINT;
    docker_tag_id BIGINT;
    laravel_tech_id BIGINT;
    react_tech_id BIGINT;
    v_post_id BIGINT;
    v_project_id BIGINT;
    v_novel_id BIGINT;
    result JSON;
BEGIN
    SELECT id INTO admin_id FROM public.users WHERE is_admin = TRUE ORDER BY created_at LIMIT 1;

    IF admin_id IS NULL THEN
        RETURN '{"error": "No admin user found. Create an admin user first."}'::JSON;
    END IF;

    SELECT id INTO tech_category_id FROM public.categories WHERE slug = 'tech';
    SELECT id INTO life_category_id FROM public.categories WHERE slug = 'life';
    SELECT id INTO laravel_tag_id FROM public.tags WHERE slug = 'laravel';
    SELECT id INTO php_tag_id FROM public.tags WHERE slug = 'php';
    SELECT id INTO docker_tag_id FROM public.tags WHERE slug = 'docker';
    SELECT id INTO laravel_tech_id FROM public.technologies WHERE slug = 'laravel';
    SELECT id INTO react_tech_id FROM public.technologies WHERE slug = 'react';

    -- Post 1
    IF NOT EXISTS (SELECT 1 FROM public.posts WHERE slug = 'building-restful-api-with-laravel') THEN
        INSERT INTO public.posts (user_id, category_id, title, slug, excerpt, content, status, is_featured, published_at)
        VALUES (admin_id, tech_category_id, '使用 Laravel 建立 RESTful API', 'building-restful-api-with-laravel',
                '這篇文章介紹如何使用 Laravel 框架建立標準的 RESTful API。',
                E'Laravel 是目前最受歡迎的 PHP 框架之一，它提供了許多強大的工具來建立 RESTful API。\n\n## 什麼是 RESTful API？\n\nREST（Representational State Transfer）是一種軟體架構風格，它定義了一組規則和約束，用於建立 Web 服務。\n\n## 使用 Laravel 建立 API\n\nLaravel 提供了 API 路由、資源控制器、Eloquent API 資源等功能，讓建立 API 變得非常簡單。\n\n## 總結\n\n使用 Laravel 建立 RESTful API 是一個高效且愉快的過程。',
                'published', TRUE, NOW())
        RETURNING id INTO v_post_id;
        INSERT INTO public.post_tag (post_id, tag_id) VALUES (v_post_id, laravel_tag_id) ON CONFLICT DO NOTHING;
        INSERT INTO public.post_tag (post_id, tag_id) VALUES (v_post_id, php_tag_id) ON CONFLICT DO NOTHING;
    END IF;

    -- Post 2
    IF NOT EXISTS (SELECT 1 FROM public.posts WHERE slug = 'docker-container-deployment') THEN
        INSERT INTO public.posts (user_id, category_id, title, slug, excerpt, content, status, is_featured, published_at)
        VALUES (admin_id, tech_category_id, 'Docker 容器化部署實戰', 'docker-container-deployment',
                '深入了解 Docker 容器化技術，學習如何將應用程式打包並部署。',
                E'Docker 是一個開源的容器化平台，它讓開發者可以將應用程式及其依賴打包到一個輕量級的容器中。\n\n## 為什麼使用 Docker？\n\nDocker 解決了「在我機器上可以運行」的問題，確保應用程式在任何環境中都能一致地運行。\n\n## Docker 基本概念\n\n- Image（映像檔）\n- Container（容器）\n- Dockerfile\n- Docker Compose\n\n## 實際部署流程\n\n從建立 Dockerfile 到使用 Docker Compose 管理多個服務，讓我們一步步來完成。',
                'published', TRUE, NOW())
        RETURNING id INTO v_post_id;
        INSERT INTO public.post_tag (post_id, tag_id) VALUES (v_post_id, docker_tag_id) ON CONFLICT DO NOTHING;
    END IF;

    -- Post 3
    IF NOT EXISTS (SELECT 1 FROM public.posts WHERE slug = 'my-2025-year-review') THEN
        INSERT INTO public.posts (user_id, category_id, title, slug, excerpt, content, status, is_featured, published_at)
        VALUES (admin_id, life_category_id, '我的 2025 年度回顧', 'my-2025-year-review',
                '回顧 2025 年，分享這一年的成長、收穫與反思。',
                E'2025 年即將結束，這一年經歷了許多挑戰與成長。\n\n## 工作與技術\n\n今年學習了許多新技術，也在工作中應用了這些知識。\n\n## 生活與反思\n\n生活中也有一些重要的轉變，讓我重新思考了很多事情。\n\n## 展望 2026\n\n新的一年，我對自己有一些新的期許和目標。',
                'published', FALSE, NOW());
    END IF;

    -- Project 1
    IF NOT EXISTS (SELECT 1 FROM public.projects WHERE slug = 'personal-blog-system') THEN
        INSERT INTO public.projects (user_id, title, slug, short_description, status, is_featured)
        VALUES (admin_id, '個人部落格系統', 'personal-blog-system', '使用 Laravel + React 的全端部落格', 'published', TRUE)
        RETURNING id INTO v_project_id;
        INSERT INTO public.project_technology (project_id, technology_id) VALUES (v_project_id, laravel_tech_id) ON CONFLICT DO NOTHING;
        INSERT INTO public.project_technology (project_id, technology_id) VALUES (v_project_id, react_tech_id) ON CONFLICT DO NOTHING;
    END IF;

    -- Project 2 (draft)
    IF NOT EXISTS (SELECT 1 FROM public.projects WHERE slug = 'task-manager') THEN
        INSERT INTO public.projects (user_id, title, slug, short_description, status)
        VALUES (admin_id, 'Task Manager', 'task-manager', '任務管理應用', 'draft');
    END IF;

    -- Novel + Chapters
    IF NOT EXISTS (SELECT 1 FROM public.novels WHERE slug = 'interstellar-drift') THEN
        INSERT INTO public.novels (user_id, title, slug, description, genre, status, is_featured)
        VALUES (admin_id, '星際漂流', 'interstellar-drift', '在浩瀚的星際中，一個孤獨的漂流者尋找著回家的路。', '科幻', 'ongoing', TRUE)
        RETURNING id INTO v_novel_id;

        INSERT INTO public.chapters (novel_id, title, chapter_number, content, word_count, status, published_at)
        VALUES (v_novel_id, '第一章：啟程', 1,
                E'太空船的引擎發出低沉的轟鳴聲，震動傳遍了整個船艙。林曉站在觀景窗前，凝視著漸漸縮小的地球。\n\n「三十年的任務，」他輕聲自語，「回來的時候，一切都會不一樣了。」\n\n船長的聲音從廣播系統中傳來：「全體船員注意，我們將在十分鐘後進入超空間跳躍。請所有人在座位上繫好安全帶。」\n\n林曉最後看了一眼那顆藍色的星球，轉身走向自己的座位。他知道，這將是一段漫長的旅程。\n\n超空間跳躍的倒計時開始了。五、四、三、二、一——\n\n一道耀眼的白光閃過，太空船「遠征號」消失在星空中。',
                206, 'published', NOW());

        INSERT INTO public.chapters (novel_id, title, chapter_number, content, word_count, status)
        VALUES (v_novel_id, '第二章：未知的訊號', 2,
                E'超空間跳躍後的第三天，一切都很平靜。\n\n直到通訊官張敏在監控台上發現了一個異常的訊號。\n\n「船長，」她的聲音帶著一絲緊張，「我們收到了一個未知來源的訊號。」\n\n船長皺起眉頭：「能確認來源嗎？」\n\n「無法確認。訊號的頻率和編碼方式都不是我們已知的任何一種。」張敏的手指在控制台上快速操作著。「但有一點很奇怪——它似乎是在回應我們的導航信標。」\n\n林曉從座位上站起來，走到通訊台旁。「讓我看看。」\n\n他仔細分析著那些跳動的波形，突然，他的眼睛瞪大了。\n\n「這不是隨機訊號，」他低聲說，「這是一段有規律的訊息。有人在試圖和我們溝通。」\n\n船艙裡一片寂靜。\n\n在遠離地球數百光年的深空，他們並不孤單。',
                206, 'draft');
    END IF;

    SELECT json_build_object(
        'posts', (SELECT COUNT(*) FROM public.posts WHERE deleted_at IS NULL),
        'projects', (SELECT COUNT(*) FROM public.projects WHERE deleted_at IS NULL),
        'novels', (SELECT COUNT(*) FROM public.novels WHERE deleted_at IS NULL),
        'chapters', (SELECT COUNT(*) FROM public.chapters WHERE deleted_at IS NULL)
    ) INTO result;

    RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.seed_sample_data TO service_role;
