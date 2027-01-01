--
-- PostgreSQL database dump
--

\restrict uvnIJyw0MSwIxVWL8fY9mxsLfyDjecCUqtdEqx1jDuUIbVrXc2v7ylKgqqq866W

-- Dumped from database version 19.0
-- Dumped by pg_dump version 19.0

-- Started on 2027-01-01 19:55:26

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- TOC entry 13 (class 2615 OID 16712)
-- Name: academic; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA academic;


--
-- TOC entry 11 (class 2615 OID 16719)
-- Name: ai_content; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA ai_content;


--
-- TOC entry 5 (class 2615 OID 16721)
-- Name: analytics; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA analytics;


--
-- TOC entry 9 (class 2615 OID 16714)
-- Name: assessment; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA assessment;


--
-- TOC entry 14 (class 2615 OID 16716)
-- Name: assignment; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA assignment;


--
-- TOC entry 15 (class 2615 OID 16717)
-- Name: attendance; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA attendance;


--
-- TOC entry 6 (class 2615 OID 16722)
-- Name: audit; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA audit;


--
-- TOC entry 18 (class 2615 OID 16720)
-- Name: billing; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA billing;


--
-- TOC entry 17 (class 2615 OID 16718)
-- Name: communication; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA communication;


--
-- TOC entry 10 (class 2615 OID 20560)
-- Name: gamification; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA gamification;


--
-- TOC entry 7 (class 2615 OID 16710)
-- Name: identity; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA identity;


--
-- TOC entry 12 (class 2615 OID 16713)
-- Name: learning; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA learning;


--
-- TOC entry 8 (class 2615 OID 16715)
-- Name: progression; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA progression;


--
-- TOC entry 16 (class 2615 OID 16711)
-- Name: school; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA school;


--
-- TOC entry 486 (class 1255 OID 22421)
-- Name: approve_and_publish_video(uuid, uuid, uuid, integer, text); Type: FUNCTION; Schema: ai_content; Owner: -
--

CREATE FUNCTION ai_content.approve_and_publish_video(p_actor uuid, p_tenant uuid, p_job uuid, p_duration integer, p_comments text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_job RECORD;
    v_content UUID;
    v_version UUID;
    v_order INTEGER;
BEGIN

    IF NOT ai_content.can_review_video(
        p_actor, p_tenant
    ) THEN
        RETURN jsonb_build_object(
            'status','FORBIDDEN'
        );
    END IF;

    IF p_duration IS NULL
       OR p_duration NOT BETWEEN 1 AND 3600
       OR p_comments IS NULL
       OR length(trim(p_comments)) NOT BETWEEN 10 AND 2000
    THEN
        RETURN jsonb_build_object(
            'status','INVALID_INPUT'
        );
    END IF;

    SELECT j.*
    INTO v_job
    FROM ai_content.video_generation_jobs j
    JOIN learning.content_assets a
      ON a.asset_id = j.final_video_asset_id
     AND a.tenant_id = j.tenant_id
    WHERE j.video_job_id = p_job
      AND j.tenant_id = p_tenant
      AND j.job_status = 'UNDER_REVIEW'
      AND j.current_stage = 'TEACHER_REVIEW'
      AND j.progress_percentage = 100
      AND a.asset_type = 'VIDEO'
      AND a.status = 'ACTIVE'
      AND a.storage_provider = 'LOCAL'
    FOR UPDATE OF j;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'status','NOT_FOUND'
        );
    END IF;

    IF v_job.requested_by = p_actor THEN
        RETURN jsonb_build_object(
            'status','SELF_APPROVAL_DENIED'
        );
    END IF;

    PERFORM 1
    FROM learning.lessons
    WHERE lesson_id = v_job.lesson_id
      AND topic_id = v_job.topic_id
      AND status = 'PUBLISHED'
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'status','INVALID_LESSON'
        );
    END IF;

    SELECT COALESCE(MAX(display_order),0) + 1
    INTO v_order
    FROM learning.lesson_contents
    WHERE lesson_id = v_job.lesson_id;

    INSERT INTO learning.video_metadata (
        asset_id,
        video_title,
        video_type,
        duration_seconds,
        language_code,
        resolution_width,
        resolution_height,
        processing_status
    )
    VALUES (
        v_job.final_video_asset_id,
        v_job.video_title,
        'AI_GENERATED',
        p_duration,
        v_job.narration_language,
        1280,
        720,
        'COMPLETED'
    );

    INSERT INTO learning.lesson_contents (
        lesson_id,
        content_title,
        content_type,
        display_order,
        is_mandatory,
        created_by
    )
    VALUES (
        v_job.lesson_id,
        v_job.video_title,
        'VIDEO',
        v_order,
        FALSE,
        p_actor
    )
    RETURNING content_id INTO v_content;

    INSERT INTO learning.content_versions (
        content_id,
        version_number,
        asset_id,
        language_code,
        source_type,
        status,
        created_by,
        published_at
    )
    VALUES (
        v_content,
        1,
        v_job.final_video_asset_id,
        v_job.narration_language,
        'AI_GENERATED',
        'PUBLISHED',
        p_actor,
        CURRENT_TIMESTAMP
    )
    RETURNING content_version_id INTO v_version;

    INSERT INTO learning.content_reviews (
        content_version_id,
        reviewer_id,
        review_status,
        review_comments,
        reviewed_at
    )
    VALUES (
        v_version,
        p_actor,
        'APPROVED',
        p_comments,
        CURRENT_TIMESTAMP
    );

    UPDATE ai_content.video_generation_jobs
    SET job_status = 'PUBLISHED',
        current_stage = 'PUBLISHED',
        published_content_version_id = v_version,
        updated_at = CURRENT_TIMESTAMP
    WHERE video_job_id = p_job;

    RETURN jsonb_build_object(
        'status','PUBLISHED',
        'contentVersionId',v_version
    );

END;
$$;


--
-- TOC entry 485 (class 1255 OID 22420)
-- Name: can_review_video(uuid, uuid); Type: FUNCTION; Schema: ai_content; Owner: -
--

CREATE FUNCTION ai_content.can_review_video(p_actor uuid, p_tenant uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM identity.users u
        JOIN identity.tenants tn
          ON tn.tenant_id = u.tenant_id
        JOIN identity.user_roles ur
          ON ur.user_id = u.user_id
        JOIN identity.roles r
          ON r.role_id = ur.role_id
        JOIN identity.role_permissions rp
          ON rp.role_id = r.role_id
        JOIN identity.permissions p
          ON p.permission_id = rp.permission_id
        WHERE u.user_id = p_actor
          AND u.tenant_id = p_tenant
          AND u.account_status = 'ACTIVE'
          AND tn.status = 'ACTIVE'
          AND ur.scope_type = 'TENANT'
          AND ur.scope_id = p_tenant
          AND r.role_name IN (
              'CONTENT_REVIEWER',
              'ACADEMIC_COORDINATOR'
          )
          AND p.permission_code = 'CONTENT_REVIEW'
    );
$$;


--
-- TOC entry 480 (class 1255 OID 22416)
-- Name: claim_video_job(); Type: FUNCTION; Schema: ai_content; Owner: -
--

CREATE FUNCTION ai_content.claim_video_job() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_job RECORD;
BEGIN

    SELECT
        j.video_job_id,
        j.video_title,
        j.narration_language,
        j.target_duration_seconds,
        e.extracted_text

    INTO v_job

    FROM ai_content.video_generation_jobs j

    JOIN ai_content.document_extractions e
      ON e.extraction_id = j.extraction_id
      AND e.document_id = j.document_id

    JOIN identity.tenants tn
      ON tn.tenant_id = j.tenant_id

    JOIN identity.users u
      ON u.user_id = j.requested_by
      AND u.tenant_id = j.tenant_id

    WHERE j.job_status = 'PENDING'
      AND j.current_stage = 'QUEUED'
      AND j.video_style = 'SLIDE_PRESENTATION'
      AND j.resolution = '720p'
      AND e.extraction_status = 'COMPLETED'
      AND tn.status = 'ACTIVE'
      AND u.account_status = 'ACTIVE'

    ORDER BY j.created_at

    LIMIT 1

    FOR UPDATE OF j SKIP LOCKED;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    UPDATE ai_content.video_generation_jobs
    SET job_status = 'PROCESSING',
        current_stage = 'SCRIPT_GENERATION',
        progress_percentage = 10,
        started_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    WHERE video_job_id = v_job.video_job_id;

    RETURN to_jsonb(v_job);

END;
$$;


--
-- TOC entry 483 (class 1255 OID 22419)
-- Name: fail_video_job(uuid); Type: FUNCTION; Schema: ai_content; Owner: -
--

CREATE FUNCTION ai_content.fail_video_job(p_job uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

    UPDATE ai_content.video_generation_jobs
    SET job_status = 'FAILED',
        current_stage = 'FAILED',
        error_message = 'Video generation failed',
        completed_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    WHERE video_job_id = p_job
      AND job_status = 'PROCESSING';

$$;


--
-- TOC entry 482 (class 1255 OID 22418)
-- Name: finish_video_job(uuid, text, bigint, text); Type: FUNCTION; Schema: ai_content; Owner: -
--

CREATE FUNCTION ai_content.finish_video_job(p_job uuid, p_filename text, p_size bigint, p_checksum text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
DECLARE
    v_job RECORD;
    v_asset UUID;
BEGIN

    IF p_filename IS NULL
       OR p_filename !~ '^[a-f0-9-]{36}\.mp4$'
       OR p_size IS NULL
       OR p_size <= 0
       OR p_checksum IS NULL
       OR p_checksum !~ '^[a-f0-9]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid video metadata';
    END IF;

    SELECT *
    INTO v_job
    FROM ai_content.video_generation_jobs
    WHERE video_job_id = p_job
      AND job_status = 'PROCESSING'
      AND current_stage = 'AUDIO_GENERATION'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid generation job';
    END IF;

    INSERT INTO learning.content_assets (
        tenant_id,
        asset_name,
        asset_type,
        file_name,
        mime_type,
        file_size_bytes,
        storage_provider,
        storage_path,
        checksum,
        uploaded_by,
        status
    )
    VALUES (
        v_job.tenant_id,
        v_job.video_title,
        'VIDEO',
        p_filename,
        'video/mp4',
        p_size,
        'LOCAL',
        p_filename,
        p_checksum,
        v_job.requested_by,
        'ACTIVE'
    )
    RETURNING asset_id INTO v_asset;

    UPDATE ai_content.video_generation_jobs
    SET final_video_asset_id = v_asset,
        current_stage = 'TEACHER_REVIEW',
        job_status = 'UNDER_REVIEW',
        progress_percentage = 100,
        completed_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    WHERE video_job_id = p_job;

    RETURN v_asset;

END;
$_$;


--
-- TOC entry 478 (class 1255 OID 22408)
-- Name: queue_video_generation(uuid, uuid, uuid, uuid, text, text, integer); Type: FUNCTION; Schema: ai_content; Owner: -
--

CREATE FUNCTION ai_content.queue_video_generation(p_actor_id uuid, p_tenant_id uuid, p_document_id uuid, p_lesson_id uuid, p_title text, p_language text, p_duration integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE
    v_document RECORD;
    v_extraction_id UUID;
    v_job_id UUID;

BEGIN

    IF p_title IS NULL
       OR length(trim(p_title)) NOT BETWEEN 3 AND 200
       OR p_language IS NULL
       OR p_language NOT IN ('en', 'ta')
       OR p_duration IS NULL
       OR p_duration NOT BETWEEN 30 AND 600
    THEN
        RETURN jsonb_build_object(
            'status', 'INVALID_INPUT'
        );
    END IF;


    -- Verify active tenant-level generation permission.

    IF NOT EXISTS (

        SELECT 1
        FROM identity.users u

        JOIN identity.tenants tn
          ON tn.tenant_id = u.tenant_id

        JOIN identity.user_roles ur
          ON ur.user_id = u.user_id

        JOIN identity.roles r
          ON r.role_id = ur.role_id

        JOIN identity.role_permissions rp
          ON rp.role_id = r.role_id

        JOIN identity.permissions p
          ON p.permission_id = rp.permission_id

        WHERE u.user_id = p_actor_id
          AND u.tenant_id = p_tenant_id
          AND u.account_status = 'ACTIVE'
          AND tn.status = 'ACTIVE'
          AND ur.scope_type = 'TENANT'
          AND ur.scope_id = p_tenant_id
          AND r.role_name IN (
              'TEACHER',
              'ACADEMIC_COORDINATOR',
              'SCHOOL_ADMIN'
          )
          AND p.permission_code = 'AI_CONTENT_GENERATE'

    ) THEN

        RETURN jsonb_build_object(
            'status', 'FORBIDDEN'
        );

    END IF;


    SELECT d.document_id, d.topic_id
    INTO v_document

    FROM ai_content.source_documents d

    JOIN learning.content_assets a
      ON a.asset_id = d.asset_id
      AND a.tenant_id = d.tenant_id

    WHERE d.document_id = p_document_id
      AND d.tenant_id = p_tenant_id
      AND d.uploaded_by = p_actor_id
      AND d.document_status = 'READY'
      AND d.validation_status = 'VALIDATED'
      AND a.status = 'ACTIVE'

    FOR UPDATE OF d;


    IF NOT FOUND THEN

        RETURN jsonb_build_object(
            'status', 'DOCUMENT_UNAVAILABLE'
        );

    END IF;


    -- Ensure document and lesson belong to the same topic.

    IF NOT EXISTS (

        SELECT 1
        FROM learning.lessons l
        JOIN academic.topics t
          ON t.topic_id = l.topic_id

        WHERE l.lesson_id = p_lesson_id
          AND l.topic_id = v_document.topic_id
          AND l.status = 'PUBLISHED'
          AND t.status = 'PUBLISHED'

    ) THEN

        RETURN jsonb_build_object(
            'status', 'INVALID_LESSON'
        );

    END IF;


    SELECT extraction_id
    INTO v_extraction_id

    FROM ai_content.document_extractions

    WHERE document_id = p_document_id
      AND extraction_status = 'COMPLETED'
      AND length(trim(extracted_text)) > 0

    ORDER BY extraction_version DESC

    LIMIT 1;


    IF v_extraction_id IS NULL THEN

        RETURN jsonb_build_object(
            'status', 'EXTRACTION_REQUIRED'
        );

    END IF;


    -- Prevent duplicate active jobs.

    SELECT video_job_id
    INTO v_job_id

    FROM ai_content.video_generation_jobs

    WHERE tenant_id = p_tenant_id
      AND document_id = p_document_id
      AND lesson_id = p_lesson_id
      AND narration_language = p_language
      AND job_status IN (
          'PENDING',
          'PROCESSING',
          'UNDER_REVIEW'
      )

    LIMIT 1;


    IF v_job_id IS NOT NULL THEN

        RETURN jsonb_build_object(
            'status', 'EXISTING_JOB',
            'jobId', v_job_id
        );

    END IF;


    INSERT INTO ai_content.video_generation_jobs (

        tenant_id,
        document_id,
        extraction_id,
        requested_by,
        topic_id,
        lesson_id,
        video_title,
        narration_language,
        video_style,
        content_mode,
        target_duration_seconds,
        resolution,
        aspect_ratio,
        include_subtitles,
        include_diagrams,
        current_stage,
        job_status,
        progress_percentage

    )
    VALUES (

        p_tenant_id,
        p_document_id,
        v_extraction_id,
        p_actor_id,
        v_document.topic_id,
        p_lesson_id,
        trim(p_title),
        p_language,
        'SLIDE_PRESENTATION',
        'SUMMARY',
        p_duration,
        '720p',
        '16:9',
        FALSE,
        FALSE,
        'QUEUED',
        'PENDING',
        0

    )

    RETURNING video_job_id
    INTO v_job_id;


    RETURN jsonb_build_object(
        'status', 'QUEUED',
        'jobId', v_job_id
    );

END;

$$;


--
-- TOC entry 479 (class 1255 OID 22412)
-- Name: register_extracted_document(uuid, uuid, uuid, text, text, text, text, bigint, text, text, text, text); Type: FUNCTION; Schema: ai_content; Owner: -
--

CREATE FUNCTION ai_content.register_extracted_document(p_actor uuid, p_tenant uuid, p_topic uuid, p_title text, p_filename text, p_type text, p_mime text, p_size bigint, p_path text, p_checksum text, p_language text, p_text text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$

DECLARE
    v_asset UUID;
    v_document UUID;
    v_extraction UUID;

BEGIN

    IF p_type NOT IN ('PDF','DOCX','PPTX')
       OR p_language NOT IN ('en','ta')
       OR p_size NOT BETWEEN 1 AND 10485760
       OR length(trim(p_text)) NOT BETWEEN 20 AND 200000
       OR length(trim(p_title)) NOT BETWEEN 3 AND 200
       OR p_path !~ '^[a-f0-9-]{36}\.(pdf|docx|pptx)$'
       OR p_checksum !~ '^[a-f0-9]{64}$'
    THEN
        RETURN jsonb_build_object('status','INVALID_INPUT');
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM identity.users u
        JOIN identity.tenants tn
          ON tn.tenant_id = u.tenant_id
        JOIN identity.user_roles ur
          ON ur.user_id = u.user_id
        JOIN identity.roles r
          ON r.role_id = ur.role_id
        JOIN identity.role_permissions rp
          ON rp.role_id = r.role_id
        JOIN identity.permissions p
          ON p.permission_id = rp.permission_id

        WHERE u.user_id = p_actor
          AND u.tenant_id = p_tenant
          AND u.account_status = 'ACTIVE'
          AND tn.status = 'ACTIVE'
          AND ur.scope_type = 'TENANT'
          AND ur.scope_id = p_tenant
          AND r.role_name IN (
              'TEACHER',
              'ACADEMIC_COORDINATOR',
              'SCHOOL_ADMIN'
          )
          AND p.permission_code = 'AI_CONTENT_GENERATE'
    ) THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM academic.topics t
        JOIN academic.chapters ch
          ON ch.chapter_id = t.chapter_id
        JOIN academic.units un
          ON un.unit_id = ch.unit_id
        JOIN academic.syllabus_versions sv
          ON sv.syllabus_version_id = un.syllabus_version_id

        WHERE t.topic_id = p_topic
          AND t.status = 'PUBLISHED'
          AND ch.status = 'PUBLISHED'
          AND un.status = 'PUBLISHED'
          AND sv.status = 'PUBLISHED'
    ) THEN
        RETURN jsonb_build_object('status','INVALID_TOPIC');
    END IF;

    INSERT INTO learning.content_assets (
        tenant_id,
        asset_name,
        asset_type,
        file_name,
        mime_type,
        file_size_bytes,
        storage_provider,
        storage_path,
        checksum,
        uploaded_by,
        status
    )
    VALUES (
        p_tenant,
        p_title,
        'DOCUMENT',
        p_filename,
        p_mime,
        p_size,
        'LOCAL',
        'documents/' || p_path,
        p_checksum,
        p_actor,
        'ACTIVE'
    )
    RETURNING asset_id INTO v_asset;

    INSERT INTO ai_content.source_documents (
        tenant_id,
        uploaded_by,
        asset_id,
        topic_id,
        document_title,
        original_filename,
        document_type,
        mime_type,
        file_size_bytes,
        file_checksum,
        source_language,
        document_status,
        validation_status
    )
    VALUES (
        p_tenant,
        p_actor,
        v_asset,
        p_topic,
        p_title,
        p_filename,
        p_type,
        p_mime,
        p_size,
        p_checksum,
        p_language,
        'READY',
        'VALIDATED'
    )
    RETURNING document_id INTO v_document;

    INSERT INTO ai_content.document_extractions (
        document_id,
        extraction_method,
        extracted_text,
        detected_language,
        word_count,
        extraction_status,
        started_at,
        completed_at
    )
    VALUES (
        v_document,
        CASE
            WHEN p_type = 'PPTX' THEN 'SLIDE_PARSER'
            ELSE 'DOCUMENT_PARSER'
        END,
        p_text,
        p_language,
        cardinality(regexp_split_to_array(trim(p_text), '\s+')),
        'COMPLETED',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    )
    RETURNING extraction_id INTO v_extraction;

    RETURN jsonb_build_object(
        'status','SUCCESS',
        'documentId',v_document,
        'extractionId',v_extraction,
        'assetId',v_asset
    );

END;

$_$;


--
-- TOC entry 481 (class 1255 OID 22417)
-- Name: save_generated_script(uuid, text); Type: FUNCTION; Schema: ai_content; Owner: -
--

CREATE FUNCTION ai_content.save_generated_script(p_job uuid, p_script text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_script UUID;
BEGIN

    INSERT INTO ai_content.video_scripts (
        video_job_id,
        script_title,
        language_code,
        full_script,
        script_status
    )
    SELECT
        video_job_id,
        video_title,
        narration_language,
        p_script,
        'UNDER_REVIEW'
    FROM ai_content.video_generation_jobs
    WHERE video_job_id = p_job
      AND job_status = 'PROCESSING'
      AND current_stage = 'SCRIPT_GENERATION'

    RETURNING script_id INTO v_script;

    IF v_script IS NULL THEN
        RAISE EXCEPTION 'Invalid generation job';
    END IF;

    UPDATE ai_content.video_generation_jobs
    SET current_stage = 'AUDIO_GENERATION',
        progress_percentage = 40,
        updated_at = CURRENT_TIMESTAMP
    WHERE video_job_id = p_job;

    RETURN v_script;

END;
$$;


--
-- TOC entry 462 (class 1255 OID 21677)
-- Name: update_multimedia_timestamp(); Type: FUNCTION; Schema: ai_content; Owner: -
--

CREATE FUNCTION ai_content.update_multimedia_timestamp() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN

    NEW.updated_at := CURRENT_TIMESTAMP;

    RETURN NEW;

END;
$$;


--
-- TOC entry 468 (class 1255 OID 22356)
-- Name: can_faculty_evaluate(uuid, uuid, uuid); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.can_faculty_evaluate(p_actor_id uuid, p_tenant_id uuid, p_attempt_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

    SELECT EXISTS (
        SELECT 1
        FROM assessment.assessment_attempts aa

        JOIN assessment.assessments a
            ON a.assessment_id = aa.assessment_id

        JOIN school.student_enrolments e
            ON e.enrolment_id = aa.enrolment_id

        JOIN school.schools sc
            ON sc.school_id = e.school_id

        JOIN identity.tenants tn
            ON tn.tenant_id = sc.tenant_id

        JOIN identity.users usr
            ON usr.user_id = p_actor_id
            AND usr.tenant_id = sc.tenant_id

        JOIN identity.user_roles ur
            ON ur.user_id = usr.user_id

        JOIN identity.roles r
            ON r.role_id = ur.role_id

        JOIN identity.role_permissions rp
            ON rp.role_id = r.role_id

        JOIN identity.permissions p
            ON p.permission_id = rp.permission_id

        WHERE aa.attempt_id = p_attempt_id
          AND sc.tenant_id = p_tenant_id
          AND sc.status = 'ACTIVE'
          AND tn.status = 'ACTIVE'
          AND e.status = 'ACTIVE'
          AND usr.account_status = 'ACTIVE'
          AND r.role_name = 'ACADEMIC_COORDINATOR'
          AND ur.scope_type = 'SCHOOL'
          AND ur.scope_id = sc.school_id
          AND p.permission_code = 'ASSESSMENT_EVALUATE'
          AND (
              a.school_id IS NULL
              OR a.school_id = e.school_id
          )
    );

$$;


--
-- TOC entry 477 (class 1255 OID 22403)
-- Name: can_student_access_assessment(uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.can_student_access_assessment(p_student_id uuid, p_tenant_id uuid, p_enrolment_id uuid, p_assessment_id uuid) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

SELECT EXISTS (

    SELECT 1

    FROM school.student_enrolments e

    JOIN school.schools sc
        ON sc.school_id = e.school_id

    JOIN identity.users usr
        ON usr.user_id = e.student_id
        AND usr.tenant_id = sc.tenant_id

    JOIN identity.tenants tn
        ON tn.tenant_id = sc.tenant_id

    JOIN academic.sections sec
        ON sec.section_id = e.section_id
        AND sec.school_id = e.school_id
        AND sec.academic_year_id = e.academic_year_id
        AND sec.campus_id IS NOT DISTINCT FROM e.campus_id

    JOIN academic.classes c
        ON c.class_id = sec.class_id

    JOIN academic.class_subjects cs
        ON cs.class_id = c.class_id
        AND cs.board_version_id = c.board_version_id

    JOIN academic.subjects s
        ON s.subject_id = cs.subject_id
        AND s.board_version_id = cs.board_version_id

    JOIN academic.board_versions bv
        ON bv.board_version_id = c.board_version_id

    JOIN academic.boards b
        ON b.board_id = bv.board_id

    JOIN academic.syllabus_versions sv
        ON sv.class_subject_id = cs.class_subject_id

    JOIN assessment.assessments a
        ON a.syllabus_version_id = sv.syllabus_version_id

    WHERE e.enrolment_id = p_enrolment_id
      AND e.student_id = p_student_id
      AND sc.tenant_id = p_tenant_id
      AND a.assessment_id = p_assessment_id

      AND e.status = 'ACTIVE'
      AND sc.status = 'ACTIVE'
      AND usr.account_status = 'ACTIVE'
      AND tn.status = 'ACTIVE'
      AND sec.status = 'ACTIVE'
      AND c.status = 'ACTIVE'
      AND cs.status = 'ACTIVE'
      AND s.status = 'ACTIVE'
      AND b.status = 'ACTIVE'
      AND bv.status = 'PUBLISHED'
      AND sv.status = 'PUBLISHED'
      AND a.status = 'PUBLISHED'

      AND (
          a.school_id IS NULL
          OR a.school_id = e.school_id
      )

      AND (
          sec.stream_id IS NULL
          OR EXISTS (
              SELECT 1
              FROM academic.stream_subjects ss
              WHERE ss.stream_id = sec.stream_id
                AND ss.class_id = sec.class_id
                AND ss.class_subject_id = cs.class_subject_id
                AND ss.status = 'ACTIVE'
          )
      )

      -- Existing game checkpoint and gate rules.

      AND gamification.can_attempt_assessment(
          e.enrolment_id,
          a.assessment_id
      )

      -- Non-chapter assessments must belong to
      -- a configured game checkpoint or treasure gate.

      AND (

          a.chapter_id IS NOT NULL

          OR EXISTS (
              SELECT 1
              FROM gamification.adventure_checkpoints cp
              WHERE cp.assessment_id = a.assessment_id
          )

          OR EXISTS (
              SELECT 1
              FROM gamification.treasure_gates tg
              WHERE tg.final_assessment_id = a.assessment_id
          )

      )

      -- Assessment must contain valid questions.

      AND EXISTS (
          SELECT 1
          FROM assessment.assessment_questions aq
          WHERE aq.assessment_id = a.assessment_id
      )

      AND NOT EXISTS (
          SELECT 1
          FROM assessment.assessment_questions aq
          WHERE aq.assessment_id = a.assessment_id
            AND NOT assessment.question_matches_scope(
                a.assessment_id,
                aq.question_id
            )
      )

      -- Never bypass academic chapter access.
      -- Every chapter represented in the assessment
      -- must already be unlocked for this student.

      AND NOT EXISTS (

          SELECT 1

          FROM assessment.assessment_questions aq

          JOIN assessment.questions q
              ON q.question_id = aq.question_id

          WHERE aq.assessment_id = a.assessment_id

            AND NOT EXISTS (

                SELECT 1

                FROM progression.student_chapter_access ca

                WHERE ca.enrolment_id = e.enrolment_id
                  AND ca.chapter_id = q.chapter_id
                  AND ca.access_status = 'UNLOCKED'

            )

      )

      AND (

          a.chapter_id IS NULL

          OR EXISTS (
              SELECT 1
              FROM progression.student_chapter_access ca
              WHERE ca.enrolment_id = e.enrolment_id
                AND ca.chapter_id = a.chapter_id
                AND ca.access_status = 'UNLOCKED'
          )

      )

      -- Cumulative assessment must cover every
      -- published unit in the syllabus.

      AND (

          NOT a.is_final_course_assessment

          OR NOT EXISTS (

              SELECT 1
              FROM academic.units u

              WHERE u.syllabus_version_id =
                    a.syllabus_version_id
                AND u.status = 'PUBLISHED'

                AND NOT EXISTS (

                    SELECT 1

                    FROM assessment.assessment_questions aq

                    JOIN assessment.questions q
                        ON q.question_id = aq.question_id

                    JOIN academic.chapters ch
                        ON ch.chapter_id = q.chapter_id

                    WHERE aq.assessment_id = a.assessment_id
                      AND ch.unit_id = u.unit_id

                )

          )

      )

);

$$;


--
-- TOC entry 450 (class 1255 OID 22346)
-- Name: evaluate_objective_answer(text, jsonb, jsonb, text, numeric, numeric); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.evaluate_objective_answer(p_type_code text, p_answer_key jsonb, p_student_answer jsonb, p_answer_text text, p_max_marks numeric, p_negative_marks numeric) RETURNS TABLE(evaluation_state text, is_correct boolean, awarded_marks numeric, penalty_marks numeric)
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$

DECLARE
    v_correct BOOLEAN;
    v_expected JSONB;
    v_actual JSONB;
    v_expected_number NUMERIC;
    v_actual_number NUMERIC;
    v_tolerance NUMERIC;

BEGIN

    IF p_max_marks IS NULL
       OR p_negative_marks IS NULL
       OR p_max_marks <= 0
       OR p_negative_marks < 0
       OR p_negative_marks > p_max_marks
    THEN
        RAISE EXCEPTION 'Invalid marking configuration';
    END IF;

    evaluation_state := 'MANUAL_REQUIRED';
    is_correct := NULL;
    awarded_marks := NULL;
    penalty_marks := NULL;

    IF p_answer_key IS NULL
       OR jsonb_typeof(p_answer_key) <> 'object'
    THEN
        RETURN NEXT;
        RETURN;
    END IF;

    CASE p_type_code

        WHEN 'MCQ_SINGLE',
             'MCQ_MULTIPLE',
             'TRUE_FALSE',
             'ASSERTION_REASON'
        THEN

            v_expected := p_answer_key -> 'optionIds';

            IF jsonb_typeof(v_expected)
               IS DISTINCT FROM 'array'
            THEN
                RETURN NEXT;
                RETURN;
            END IF;

            IF jsonb_array_length(v_expected) = 0 THEN
                RETURN NEXT;
                RETURN;
            END IF;

            IF EXISTS (
                SELECT 1
                FROM jsonb_array_elements(v_expected) x
                WHERE jsonb_typeof(x) <> 'string'
                   OR (x #>> '{}') !~*
                   '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            ) THEN
                RETURN NEXT;
                RETURN;
            END IF;

            IF p_type_code <> 'MCQ_MULTIPLE'
               AND jsonb_array_length(v_expected) <> 1
            THEN
                RETURN NEXT;
                RETURN;
            END IF;

            IF (
                SELECT COUNT(DISTINCT value)
                FROM jsonb_array_elements(v_expected)
            ) <> jsonb_array_length(v_expected)
            THEN
                RETURN NEXT;
                RETURN;
            END IF;

            IF p_student_answer IS NULL
               AND p_answer_text IS NULL
            THEN
                evaluation_state := 'UNANSWERED';
                awarded_marks := 0;
                penalty_marks := 0;

                RETURN NEXT;
                RETURN;
            END IF;

            v_actual := p_student_answer -> 'optionIds';

            IF jsonb_typeof(v_actual)
               IS DISTINCT FROM 'array'
            THEN
                RETURN NEXT;
                RETURN;
            END IF;

            v_correct :=
                v_expected @> v_actual
                AND v_actual @> v_expected
                AND jsonb_array_length(v_expected)
                    = jsonb_array_length(v_actual);

        WHEN 'FILL_BLANK'
        THEN

            v_expected := p_answer_key -> 'acceptedAnswers';

            IF jsonb_typeof(v_expected)
               IS DISTINCT FROM 'array'
            THEN
                RETURN NEXT;
                RETURN;
            END IF;

            IF jsonb_array_length(v_expected) = 0
               OR EXISTS (
                   SELECT 1
                   FROM jsonb_array_elements(v_expected) x
                   WHERE jsonb_typeof(x) <> 'string'
                      OR btrim(x #>> '{}') = ''
               )
            THEN
                RETURN NEXT;
                RETURN;
            END IF;

            IF p_answer_text IS NULL
               AND p_student_answer IS NULL
            THEN
                evaluation_state := 'UNANSWERED';
                awarded_marks := 0;
                penalty_marks := 0;

                RETURN NEXT;
                RETURN;
            END IF;

            IF p_answer_text IS NULL THEN
                RETURN NEXT;
                RETURN;
            END IF;

            SELECT EXISTS (
                SELECT 1
                FROM jsonb_array_elements_text(v_expected) x
                WHERE btrim(x) = btrim(p_answer_text)
            )
            INTO v_correct;

        WHEN 'NUMERICAL'
        THEN

            IF jsonb_typeof(p_answer_key -> 'value')
               IS DISTINCT FROM 'number'
            THEN
                RETURN NEXT;
                RETURN;
            END IF;

            IF p_answer_key ? 'tolerance'
               AND jsonb_typeof(p_answer_key -> 'tolerance')
                   IS DISTINCT FROM 'number'
            THEN
                RETURN NEXT;
                RETURN;
            END IF;

            v_expected_number :=
                (p_answer_key ->> 'value')::NUMERIC;

            v_tolerance := COALESCE(
                (p_answer_key ->> 'tolerance')::NUMERIC,
                0
            );

            IF v_tolerance < 0 THEN
                RETURN NEXT;
                RETURN;
            END IF;

            IF p_answer_text IS NULL
               AND p_student_answer IS NULL
            THEN
                evaluation_state := 'UNANSWERED';
                awarded_marks := 0;
                penalty_marks := 0;

                RETURN NEXT;
                RETURN;
            END IF;

            IF p_answer_text IS NULL THEN
                RETURN NEXT;
                RETURN;
            END IF;

            IF length(p_answer_text) > 100
               OR btrim(p_answer_text) !~
                  '^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)$'
            THEN
                v_correct := FALSE;
            ELSE

                v_actual_number :=
                    btrim(p_answer_text)::NUMERIC;

                v_correct :=
                    abs(
                        v_actual_number -
                        v_expected_number
                    ) <= v_tolerance;

            END IF;

        ELSE

            RETURN NEXT;
            RETURN;

    END CASE;

    evaluation_state := 'AUTO_EVALUATED';
    is_correct := v_correct;

    IF v_correct THEN

        awarded_marks := p_max_marks;
        penalty_marks := 0;

    ELSE

        awarded_marks := 0;
        penalty_marks := p_negative_marks;

    END IF;

    RETURN NEXT;

END;

$_$;


--
-- TOC entry 453 (class 1255 OID 22350)
-- Name: evaluate_submitted_attempt(uuid, uuid, uuid); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.evaluate_submitted_attempt(p_attempt_id uuid, p_student_id uuid, p_tenant_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE
    v_attempt RECORD;
    v_question RECORD;
    v_evaluation RECORD;
    v_result_id UUID;
    v_student_answer_id UUID;

    v_total NUMERIC := 0;
    v_obtained NUMERIC := 0;
    v_penalty NUMERIC := 0;

    v_correct INTEGER := 0;
    v_incorrect INTEGER := 0;
    v_unanswered INTEGER := 0;
    v_manual INTEGER := 0;
    v_count INTEGER := 0;

BEGIN

    SELECT
        aa.attempt_id,
        aa.assessment_id,
        aa.enrolment_id,
        aa.attempt_status,
        a.total_marks,
        a.chapter_id,
        a.syllabus_version_id,
        a.status AS assessment_status,
        a.updated_at AS assessment_updated_at,
        aa.started_at

    INTO v_attempt

    FROM assessment.assessment_attempts aa

    JOIN assessment.assessments a
        ON a.assessment_id = aa.assessment_id

    JOIN school.student_enrolments e
        ON e.enrolment_id = aa.enrolment_id

    JOIN school.schools sc
        ON sc.school_id = e.school_id

    JOIN identity.users usr
        ON usr.user_id = e.student_id
        AND usr.tenant_id = sc.tenant_id

    JOIN identity.tenants tn
        ON tn.tenant_id = sc.tenant_id

    

    WHERE aa.attempt_id = p_attempt_id
      AND e.student_id = p_student_id
      AND sc.tenant_id = p_tenant_id
      AND e.status = 'ACTIVE'
      AND sc.status = 'ACTIVE'
      AND usr.account_status = 'ACTIVE'
      AND tn.status = 'ACTIVE'
      AND assessment.can_student_access_assessment(
            p_student_id,
            p_tenant_id,
            e.enrolment_id,
            a.assessment_id
        )
      AND (a.school_id IS NULL OR a.school_id = e.school_id)

    FOR UPDATE OF aa;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'status', 'NOT_FOUND'
        );
    END IF;

    IF v_attempt.attempt_status = 'EVALUATED' THEN

        SELECT result_id
        INTO v_result_id
        FROM assessment.assessment_results
        WHERE attempt_id = p_attempt_id
          AND result_status = 'PUBLISHED';

        RETURN jsonb_build_object(
            'status', 'ALREADY_EVALUATED',
            'resultId', v_result_id
        );

    END IF;

    IF v_attempt.attempt_status <> 'SUBMITTED' THEN

        RETURN jsonb_build_object(
            'status', 'NOT_READY',
            'attemptStatus', v_attempt.attempt_status
        );

    END IF;

    IF v_attempt.assessment_status <> 'PUBLISHED'
       OR v_attempt.assessment_updated_at > v_attempt.started_at
       OR EXISTS (
           SELECT 1
           FROM assessment.assessment_sections ase
           WHERE ase.assessment_id = v_attempt.assessment_id
             AND ase.required_question_count IS NOT NULL
       )
    THEN

        UPDATE assessment.assessment_attempts
        SET attempt_status = 'UNDER_EVALUATION'
        WHERE attempt_id = p_attempt_id;

        RETURN jsonb_build_object(
            'status', 'MANUAL_REQUIRED'
        );

    END IF;

    FOR v_question IN

        SELECT
            aq.assessment_question_id,
            aq.question_id,
            aq.marks,
            aq.negative_marks,
            aq.created_at AS mapping_created_at,

            q.status AS question_status,
            q.updated_at AS question_updated_at,
            q.chapter_id,
            q.syllabus_version_id,

            qb.tenant_id AS bank_tenant_id,
            qb.visibility AS bank_visibility,
            qb.status AS bank_status,

            qt.type_code,
            qt.supports_auto_evaluation,
            qt.status AS type_status,

            ak.answer_data AS answer_key,
            ak.evaluation_method,
            ak.updated_at AS key_updated_at,

            sa.student_answer_id,
            sa.answer_data,
            sa.answer_text

        FROM assessment.assessment_questions aq

        JOIN assessment.questions q
            ON q.question_id = aq.question_id

        JOIN assessment.question_types qt
            ON qt.question_type_id = q.question_type_id

        JOIN assessment.question_banks qb
            ON qb.question_bank_id = q.question_bank_id

        LEFT JOIN assessment.question_answer_keys ak
            ON ak.question_id = q.question_id

        LEFT JOIN assessment.student_answers sa
            ON sa.assessment_question_id =
                aq.assessment_question_id
            AND sa.attempt_id = p_attempt_id

        WHERE aq.assessment_id =
            v_attempt.assessment_id

        ORDER BY aq.question_order

    LOOP

        v_count := v_count + 1;
        v_total := v_total + v_question.marks;

        IF v_question.question_status <> 'APPROVED'
           OR v_question.type_status <> 'ACTIVE'
           OR v_question.bank_status <> 'ACTIVE'
           OR NOT assessment.question_matches_scope(
            v_attempt.assessment_id,
            v_question.question_id
        )
           OR v_question.syllabus_version_id IS DISTINCT FROM
                v_attempt.syllabus_version_id
           OR NOT (
                v_question.bank_tenant_id
                    IS NOT DISTINCT FROM p_tenant_id
                OR (
                    v_question.bank_tenant_id IS NULL
                    AND v_question.bank_visibility = 'GLOBAL'
                )
           )
           OR v_question.question_updated_at >
                v_attempt.started_at
           OR v_question.mapping_created_at >
                v_attempt.started_at
           OR v_question.key_updated_at >
                v_attempt.started_at
           OR v_question.supports_auto_evaluation
                IS DISTINCT FROM TRUE
           OR v_question.evaluation_method
                IS DISTINCT FROM 'AUTOMATIC'
        THEN
            v_manual := v_manual + 1;
            CONTINUE;
        END IF;

        -- Validate option-based answer keys.

        IF v_question.type_code IN (
            'MCQ_SINGLE',
            'MCQ_MULTIPLE',
            'TRUE_FALSE',
            'ASSERTION_REASON'
        ) THEN

            IF jsonb_typeof(
                v_question.answer_key -> 'optionIds'
            ) IS DISTINCT FROM 'array'
            THEN
                v_manual := v_manual + 1;
                CONTINUE;
            END IF;

            IF EXISTS (
                SELECT 1
                FROM jsonb_array_elements_text(
                    v_question.answer_key -> 'optionIds'
                ) AS expected(option_id)

                WHERE NOT EXISTS (
                    SELECT 1
                    FROM assessment.question_options qo
                    WHERE qo.question_id =
                        v_question.question_id
                    AND qo.option_id::text =
                        expected.option_id
                )
            ) THEN
                v_manual := v_manual + 1;
                CONTINUE;
            END IF;

        END IF;

        SELECT *
        INTO v_evaluation

        FROM assessment.evaluate_objective_answer(
            v_question.type_code,
            v_question.answer_key,
            v_question.answer_data,
            v_question.answer_text,
            v_question.marks,
            v_question.negative_marks
        );

        IF v_evaluation.evaluation_state =
            'MANUAL_REQUIRED'
        THEN
            v_manual := v_manual + 1;
            CONTINUE;
        END IF;

        v_obtained := v_obtained +
            v_evaluation.awarded_marks;

        v_penalty := v_penalty +
            v_evaluation.penalty_marks;

        IF v_evaluation.evaluation_state =
            'UNANSWERED'
        THEN
            v_unanswered := v_unanswered + 1;

        ELSIF v_evaluation.is_correct THEN
            v_correct := v_correct + 1;

        ELSE
            v_incorrect := v_incorrect + 1;

        END IF;

    END LOOP;

    -- Never publish an incomplete evaluation.

    IF v_manual > 0
       OR v_count = 0
       OR v_total <> v_attempt.total_marks
    THEN

        UPDATE assessment.assessment_attempts
        SET attempt_status = 'UNDER_EVALUATION'
        WHERE attempt_id = p_attempt_id;

        RETURN jsonb_build_object(
            'status', 'MANUAL_REQUIRED'
        );

    END IF;

    -- Save individual answer evaluations.

    FOR v_question IN

        SELECT
            aq.assessment_question_id,
            aq.marks,
            aq.negative_marks,
            qt.type_code,
            ak.answer_data AS answer_key,
            sa.student_answer_id,
            sa.answer_data,
            sa.answer_text

        FROM assessment.assessment_questions aq

        JOIN assessment.questions q
            ON q.question_id = aq.question_id

        JOIN assessment.question_types qt
            ON qt.question_type_id = q.question_type_id

        JOIN assessment.question_answer_keys ak
            ON ak.question_id = q.question_id

        LEFT JOIN assessment.student_answers sa
            ON sa.assessment_question_id =
                aq.assessment_question_id
            AND sa.attempt_id = p_attempt_id

        WHERE aq.assessment_id =
            v_attempt.assessment_id

    LOOP

        v_student_answer_id :=
            v_question.student_answer_id;

        IF v_student_answer_id IS NULL THEN

            INSERT INTO assessment.student_answers (
                assessment_id,
                attempt_id,
                assessment_question_id,
                answer_status
            )
            VALUES (
                v_attempt.assessment_id,
                p_attempt_id,
                v_question.assessment_question_id,
                'UNANSWERED'
            )
            RETURNING student_answer_id
            INTO v_student_answer_id;

        END IF;

        SELECT *
        INTO v_evaluation

        FROM assessment.evaluate_objective_answer(
            v_question.type_code,
            v_question.answer_key,
            v_question.answer_data,
            v_question.answer_text,
            v_question.marks,
            v_question.negative_marks
        );

        INSERT INTO assessment.answer_evaluations (
            student_answer_id,
            evaluation_number,
            evaluation_type,
            awarded_marks,
            penalty_marks,
            is_correct,
            evaluation_status,
            is_final,
            evaluated_at
        )
        VALUES (
            v_student_answer_id,
            1,
            'AUTOMATIC',
            v_evaluation.awarded_marks,
            v_evaluation.penalty_marks,
            v_evaluation.is_correct,
            'APPROVED',
            TRUE,
            CURRENT_TIMESTAMP
        );

    END LOOP;

    -- Final score cannot fall below zero.

    v_obtained := GREATEST(
        0,
        v_obtained - v_penalty
    );

    UPDATE assessment.assessment_attempts
    SET attempt_status = 'EVALUATED'
    WHERE attempt_id = p_attempt_id;

    INSERT INTO assessment.assessment_results (
        attempt_id,
        total_marks,
        obtained_marks,
        correct_answers,
        incorrect_answers,
        unanswered_questions,
        result_status,
        finalized_at,
        published_at
    )
    VALUES (
        p_attempt_id,
        v_total,
        v_obtained,
        v_correct,
        v_incorrect,
        v_unanswered,
        'PUBLISHED',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    )
    RETURNING result_id INTO v_result_id;

    -- Existing result triggers execute here.

    RETURN jsonb_build_object(
        'status', 'PUBLISHED',
        'resultId', v_result_id,
        'totalMarks', v_total,
        'obtainedMarks', v_obtained,
        'percentage',
            ROUND(v_obtained * 100 / v_total, 6),
        'exceeds70Percent',
            v_obtained * 100 > v_total * 70
    );

END;

$$;


--
-- TOC entry 449 (class 1255 OID 22357)
-- Name: get_manual_review(uuid, uuid, uuid); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.get_manual_review(p_actor_id uuid, p_tenant_id uuid, p_attempt_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE
    v_questions JSONB;

BEGIN

    IF NOT assessment.can_faculty_evaluate(
        p_actor_id,
        p_tenant_id,
        p_attempt_id
    ) THEN
        RETURN jsonb_build_object(
            'status', 'FORBIDDEN'
        );
    END IF;

    SELECT jsonb_agg(
        jsonb_build_object(
            'assessmentQuestionId',
                aq.assessment_question_id,
            'questionText', q.question_text,
            'typeCode', qt.type_code,
            'maximumMarks', aq.marks,
            'maximumPenalty', aq.negative_marks,
            'answerText', sa.answer_text,
            'answerData', sa.answer_data,
            'answerStatus',
                COALESCE(sa.answer_status, 'UNANSWERED'),
            'modelAnswer', ak.model_answer,
            'markingScheme', ak.marking_scheme,
            'answerKey', ak.answer_data
        )
        ORDER BY aq.question_order
    )
    INTO v_questions

    FROM assessment.assessment_attempts aa

    JOIN assessment.assessment_questions aq
        ON aq.assessment_id = aa.assessment_id

    JOIN assessment.questions q
        ON q.question_id = aq.question_id

    JOIN assessment.question_types qt
        ON qt.question_type_id = q.question_type_id

    JOIN assessment.question_banks qb
        ON qb.question_bank_id = q.question_bank_id

    LEFT JOIN assessment.student_answers sa
        ON sa.attempt_id = aa.attempt_id
        AND sa.assessment_question_id =
            aq.assessment_question_id

    LEFT JOIN assessment.question_answer_keys ak
        ON ak.question_id = q.question_id

    WHERE aa.attempt_id = p_attempt_id
      AND aa.attempt_status = 'UNDER_EVALUATION'
      AND (
          qb.tenant_id = p_tenant_id
          OR (
              qb.tenant_id IS NULL
              AND qb.visibility = 'GLOBAL'
          )
      );

    RETURN jsonb_build_object(
        'status', 'SUCCESS',
        'questions', COALESCE(v_questions, '[]'::jsonb)
    );

END;

$$;


--
-- TOC entry 463 (class 1255 OID 22283)
-- Name: get_question_importance(numeric); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.get_question_importance(p_frequency numeric) RETURNS character varying
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
    SELECT
        CASE
            WHEN p_frequency >= 80 THEN 'VERY_HIGH'
            WHEN p_frequency >= 60 THEN 'HIGH'
            WHEN p_frequency >= 40 THEN 'MEDIUM'
            ELSE 'LOW'
        END::VARCHAR;
$$;


--
-- TOC entry 469 (class 1255 OID 22358)
-- Name: publish_manual_result(uuid, uuid, uuid, jsonb, text); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.publish_manual_result(p_actor_id uuid, p_tenant_id uuid, p_attempt_id uuid, p_evaluations jsonb, p_feedback text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE
    v_attempt RECORD;
    v_question RECORD;
    v_item JSONB;
    v_marks NUMERIC;
    v_penalty NUMERIC;
    v_total NUMERIC := 0;
    v_obtained NUMERIC := 0;
    v_correct INTEGER := 0;
    v_incorrect INTEGER := 0;
    v_unanswered INTEGER := 0;
    v_count INTEGER;
    v_answer_id UUID;
    v_result_id UUID;
    v_answered BOOLEAN;

BEGIN

    IF NOT assessment.can_faculty_evaluate(
        p_actor_id,
        p_tenant_id,
        p_attempt_id
    ) THEN
        RETURN jsonb_build_object(
            'status', 'FORBIDDEN'
        );
    END IF;

    SELECT
        aa.assessment_id,
        aa.attempt_status,
        aa.started_at,
        a.total_marks,
        a.chapter_id,
        a.syllabus_version_id,
        a.updated_at,
        a.status AS assessment_status
    INTO v_attempt

    FROM assessment.assessment_attempts aa

    JOIN assessment.assessments a
        ON a.assessment_id = aa.assessment_id

    WHERE aa.attempt_id = p_attempt_id

    FOR UPDATE OF aa;

    IF NOT FOUND
       OR v_attempt.attempt_status <> 'UNDER_EVALUATION'
    THEN
        RETURN jsonb_build_object(
            'status', 'NOT_READY'
        );
    END IF;

    IF EXISTS (
        SELECT 1
        FROM assessment.assessment_results
        WHERE attempt_id = p_attempt_id
    ) THEN
        RETURN jsonb_build_object(
            'status', 'RESULT_EXISTS'
        );
    END IF;

    IF jsonb_typeof(p_evaluations)
       IS DISTINCT FROM 'array'
    THEN
        RAISE EXCEPTION 'Invalid evaluation data';
    END IF;

    IF jsonb_array_length(p_evaluations) > 500
       OR length(COALESCE(p_feedback, '')) > 5000
    THEN
        RAISE EXCEPTION 'Evaluation input too large';
    END IF;

    -- Optional-question scoring requires separate rules.

    IF v_attempt.assessment_status <> 'PUBLISHED'
       OR v_attempt.updated_at > v_attempt.started_at
       OR EXISTS (
           SELECT 1
           FROM assessment.assessment_sections s
           WHERE s.assessment_id = v_attempt.assessment_id
             AND s.required_question_count IS NOT NULL
       )
    THEN
        RETURN jsonb_build_object(
            'status', 'CONFIGURATION_REVIEW_REQUIRED'
        );
    END IF;

    SELECT COUNT(*)::integer
    INTO v_count
    FROM assessment.assessment_questions
    WHERE assessment_id = v_attempt.assessment_id;

    IF v_count = 0
       OR jsonb_array_length(p_evaluations) <> v_count
    THEN
        RAISE EXCEPTION
            'Every assessment question must be evaluated';
    END IF;

    IF (
        SELECT COUNT(
            DISTINCT value ->> 'assessmentQuestionId'
        )
        FROM jsonb_array_elements(p_evaluations)
    ) <> v_count
    THEN
        RAISE EXCEPTION 'Duplicate or missing questions';
    END IF;

    FOR v_item IN
        SELECT value
        FROM jsonb_array_elements(p_evaluations)
    LOOP

        SELECT
            aq.assessment_question_id,
            aq.marks,
            aq.negative_marks
        INTO v_question

        FROM assessment.assessment_questions aq

        JOIN assessment.questions q
            ON q.question_id = aq.question_id

        JOIN assessment.question_banks qb
            ON qb.question_bank_id = q.question_bank_id

        WHERE aq.assessment_id = v_attempt.assessment_id
          AND aq.assessment_question_id =
              (v_item ->> 'assessmentQuestionId')::UUID
          AND assessment.question_matches_scope(
            v_attempt.assessment_id,
            q.question_id
        )
          AND q.syllabus_version_id =
              v_attempt.syllabus_version_id
          AND q.status = 'APPROVED'
          AND qb.status = 'ACTIVE'
          AND q.updated_at <= v_attempt.started_at
          AND aq.created_at <= v_attempt.started_at
          AND (
              qb.tenant_id = p_tenant_id
              OR (
                  qb.tenant_id IS NULL
                  AND qb.visibility = 'GLOBAL'
              )
          );

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Invalid or modified assessment question';
        END IF;

        IF jsonb_typeof(v_item -> 'marks')
               IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_item -> 'penalty')
               IS DISTINCT FROM 'number'
        THEN
            RAISE EXCEPTION 'Invalid marks format';
        END IF;

        v_marks := (v_item ->> 'marks')::NUMERIC;
        v_penalty := (v_item ->> 'penalty')::NUMERIC;

        IF v_marks < 0
           OR v_marks > v_question.marks
           OR v_penalty < 0
           OR v_penalty > v_question.negative_marks
           OR v_marks <> ROUND(v_marks, 2)
           OR v_penalty <> ROUND(v_penalty, 2)
           OR (v_marks > 0 AND v_penalty > 0)
        THEN
            RAISE EXCEPTION 'Marks exceed allowed limits';
        END IF;

        v_answer_id := NULL;

        SELECT
            student_answer_id,
            answer_status = 'ANSWERED'
        INTO v_answer_id, v_answered

        FROM assessment.student_answers

        WHERE attempt_id = p_attempt_id
          AND assessment_question_id =
              v_question.assessment_question_id;

        IF NOT FOUND THEN

            INSERT INTO assessment.student_answers (
                assessment_id,
                attempt_id,
                assessment_question_id,
                answer_status
            )
            VALUES (
                v_attempt.assessment_id,
                p_attempt_id,
                v_question.assessment_question_id,
                'UNANSWERED'
            )
            RETURNING student_answer_id
            INTO v_answer_id;

            v_answered := FALSE;

        END IF;

        IF NOT v_answered
           AND (v_marks <> 0 OR v_penalty <> 0)
        THEN
            RAISE EXCEPTION
                'Unanswered questions must receive zero marks';
        END IF;

        INSERT INTO assessment.answer_evaluations (
            student_answer_id,
            evaluation_number,
            evaluation_type,
            evaluated_by,
            awarded_marks,
            penalty_marks,
            is_correct,
            feedback,
            evaluation_status,
            is_final
        )
        VALUES (
            v_answer_id,
            1,
            'MANUAL',
            p_actor_id,
            v_marks,
            v_penalty,
            CASE
                WHEN NOT v_answered THEN NULL
                ELSE v_marks = v_question.marks
            END,
            LEFT(v_item ->> 'feedback', 2000),
            'APPROVED',
            TRUE
        );

        v_total := v_total + v_question.marks;

        v_obtained :=
            v_obtained + v_marks - v_penalty;

        IF NOT v_answered THEN
            v_unanswered := v_unanswered + 1;
        ELSIF v_marks = v_question.marks THEN
            v_correct := v_correct + 1;
        ELSE
            v_incorrect := v_incorrect + 1;
        END IF;

    END LOOP;

    IF v_total <> v_attempt.total_marks THEN
        RAISE EXCEPTION 'Assessment total marks mismatch';
    END IF;

    v_obtained := GREATEST(0, v_obtained);

    UPDATE assessment.assessment_attempts
    SET attempt_status = 'EVALUATED'
    WHERE attempt_id = p_attempt_id;

    INSERT INTO assessment.assessment_results (
        attempt_id,
        total_marks,
        obtained_marks,
        correct_answers,
        incorrect_answers,
        unanswered_questions,
        feedback,
        result_status,
        finalized_by,
        finalized_at,
        published_at
    )
    VALUES (
        p_attempt_id,
        v_total,
        v_obtained,
        v_correct,
        v_incorrect,
        v_unanswered,
        p_feedback,
        'PUBLISHED',
        p_actor_id,
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    )
    RETURNING result_id INTO v_result_id;

    RETURN jsonb_build_object(
        'status', 'PUBLISHED',
        'resultId', v_result_id,
        'totalMarks', v_total,
        'obtainedMarks', v_obtained,
        'percentage',
            ROUND(v_obtained * 100 / v_total, 6),
        'exceeds70Percent',
            v_obtained * 100 > v_total * 70
    );

END;

$$;


--
-- TOC entry 476 (class 1255 OID 22400)
-- Name: question_matches_scope(uuid, uuid); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.question_matches_scope(p_assessment_id uuid, p_question_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

SELECT EXISTS (

    SELECT 1

    FROM assessment.assessments a

    JOIN assessment.questions q
        ON q.syllabus_version_id =
           a.syllabus_version_id

    JOIN academic.chapters ch
        ON ch.chapter_id = q.chapter_id
        AND ch.syllabus_version_id =
            a.syllabus_version_id

    JOIN academic.units u
        ON u.unit_id = ch.unit_id
        AND u.syllabus_version_id =
            a.syllabus_version_id

    WHERE a.assessment_id = p_assessment_id
      AND q.question_id = p_question_id
      AND ch.status = 'PUBLISHED'
      AND u.status = 'PUBLISHED'

      AND (

          -- Topic assessment

          (
              a.topic_id IS NOT NULL
              AND q.topic_id = a.topic_id
              AND a.unit_id = ch.unit_id

              AND (
                  a.chapter_id IS NULL
                  OR a.chapter_id = q.chapter_id
              )

              AND EXISTS (
                  SELECT 1
                  FROM academic.topics t
                  WHERE t.topic_id = a.topic_id
                    AND t.chapter_id = ch.chapter_id
                    AND t.status = 'PUBLISHED'
              )
          )

          OR

          -- Chapter assessment

          (
              a.topic_id IS NULL
              AND a.chapter_id IS NOT NULL
              AND q.chapter_id = a.chapter_id

              AND (
                  a.unit_id IS NULL
                  OR a.unit_id = ch.unit_id
              )
          )

          OR

          -- Unit assessment

          (
              a.topic_id IS NULL
              AND a.chapter_id IS NULL
              AND a.unit_id IS NOT NULL
              AND ch.unit_id = a.unit_id
              AND NOT a.is_progression_assessment
          )

          OR

          -- Final cumulative assessment

          (
              a.is_final_course_assessment = TRUE
              AND a.topic_id IS NULL
              AND a.chapter_id IS NULL
              AND a.unit_id IS NULL
              AND NOT a.is_progression_assessment
          )

      )

);

$$;


--
-- TOC entry 421 (class 1255 OID 22290)
-- Name: refresh_all_question_frequencies(); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.refresh_all_question_frequencies() RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE

    v_group RECORD;

    v_count INTEGER := 0;

BEGIN

    FOR v_group IN

        SELECT similarity_group_id
        FROM assessment.question_similarity_groups

    LOOP

        PERFORM assessment.refresh_question_frequency(
            v_group.similarity_group_id
        );

        v_count := v_count + 1;

    END LOOP;

    RETURN v_count;

END;
$$;


--
-- TOC entry 420 (class 1255 OID 22289)
-- Name: refresh_question_frequency(uuid); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.refresh_question_frequency(p_group_id uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN

    DELETE FROM assessment.question_frequency_statistics
    WHERE similarity_group_id = p_group_id
    AND NOT EXISTS
    (
        SELECT 1
        FROM assessment.v_live_question_frequency
        WHERE similarity_group_id = p_group_id
    );

    INSERT INTO assessment.question_frequency_statistics
    (
        similarity_group_id,
        total_occurrences,
        distinct_paper_count,
        distinct_year_count,
        total_papers_analyzed,
        appearance_years,
        first_appeared_year,
        last_appeared_year,
        importance_level,
        average_marks,
        calculated_at
    )
    SELECT
        similarity_group_id,
        total_occurrences,
        distinct_paper_count,
        distinct_year_count,
        total_papers_analyzed,
        appearance_years,
        first_appeared_year,
        last_appeared_year,

        assessment.get_question_importance(
            frequency_percentage
        ),

        average_marks,
        CURRENT_TIMESTAMP

    FROM assessment.v_live_question_frequency

    WHERE similarity_group_id = p_group_id

    ON CONFLICT (similarity_group_id)

    DO UPDATE SET

        total_occurrences =
            EXCLUDED.total_occurrences,

        distinct_paper_count =
            EXCLUDED.distinct_paper_count,

        distinct_year_count =
            EXCLUDED.distinct_year_count,

        total_papers_analyzed =
            EXCLUDED.total_papers_analyzed,

        appearance_years =
            EXCLUDED.appearance_years,

        first_appeared_year =
            EXCLUDED.first_appeared_year,

        last_appeared_year =
            EXCLUDED.last_appeared_year,

        importance_level =
            EXCLUDED.importance_level,

        average_marks =
            EXCLUDED.average_marks,

        calculated_at =
            CURRENT_TIMESTAMP;

END;
$$;


--
-- TOC entry 465 (class 1255 OID 22295)
-- Name: validate_previous_question_mapping(); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.validate_previous_question_mapping() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE

    v_paper_subject UUID;

    v_target_subject UUID;

    v_paper_class UUID;

    v_target_class UUID;

    v_paper_board UUID;

    v_target_board UUID;

BEGIN

    SELECT
        cs.subject_id,
        cs.class_id,
        bv.board_id

    INTO
        v_paper_subject,
        v_paper_class,
        v_paper_board

    FROM assessment.previous_year_questions q

    JOIN assessment.previous_year_papers p
        ON p.paper_id = q.paper_id

    JOIN academic.class_subjects cs
        ON cs.class_subject_id = p.class_subject_id

    JOIN academic.board_versions bv
        ON bv.board_version_id = cs.board_version_id

    WHERE q.previous_question_id =
        NEW.previous_question_id;


    SELECT
        cs.subject_id,
        cs.class_id,
        bv.board_id

    INTO
        v_target_subject,
        v_target_class,
        v_target_board

    FROM academic.syllabus_versions sv

    JOIN academic.class_subjects cs
        ON cs.class_subject_id = sv.class_subject_id

    JOIN academic.board_versions bv
        ON bv.board_version_id = cs.board_version_id

    WHERE sv.syllabus_version_id =
        NEW.syllabus_version_id;


    IF v_paper_board IS DISTINCT FROM v_target_board
    OR v_paper_class IS DISTINCT FROM v_target_class
    OR v_paper_subject IS DISTINCT FROM v_target_subject
    THEN

        RAISE EXCEPTION
            'Question paper and target syllabus do not match';

    END IF;


    IF NEW.unit_id IS NOT NULL
    AND NOT EXISTS
    (
        SELECT 1
        FROM academic.units
        WHERE unit_id = NEW.unit_id
        AND syllabus_version_id =
            NEW.syllabus_version_id
    )
    THEN
        RAISE EXCEPTION 'Invalid unit mapping';
    END IF;


    IF NEW.chapter_id IS NOT NULL
    AND NOT EXISTS
    (
        SELECT 1
        FROM academic.chapters
        WHERE chapter_id = NEW.chapter_id
        AND syllabus_version_id =
            NEW.syllabus_version_id
    )
    THEN
        RAISE EXCEPTION 'Invalid chapter mapping';
    END IF;


    IF NEW.topic_id IS NOT NULL
    AND NOT EXISTS
    (
        SELECT 1

        FROM academic.topics t

        JOIN academic.chapters c
            ON c.chapter_id = t.chapter_id

        WHERE t.topic_id = NEW.topic_id
        AND c.syllabus_version_id =
            NEW.syllabus_version_id
    )
    THEN
        RAISE EXCEPTION 'Invalid topic mapping';
    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 439 (class 1255 OID 22293)
-- Name: validate_question_similarity_member(); Type: FUNCTION; Schema: assessment; Owner: -
--

CREATE FUNCTION assessment.validate_question_similarity_member() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN

    IF NOT EXISTS
    (
        SELECT 1

        FROM assessment.question_similarity_groups g

        JOIN assessment.previous_year_questions q
            ON q.previous_question_id =
                NEW.previous_question_id

        JOIN assessment.previous_year_papers p
            ON p.paper_id = q.paper_id

        WHERE g.similarity_group_id =
            NEW.similarity_group_id

        AND g.tenant_id = p.tenant_id

        AND g.class_subject_id =
            p.class_subject_id

        AND g.language_code =
            p.language_code
    )
    THEN

        RAISE EXCEPTION
            'Question and similarity group must belong to the same tenant, class, subject and language';

    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 490 (class 1255 OID 22429)
-- Name: create_faculty_assignment(uuid, uuid, uuid, uuid, text, text, text, numeric, timestamp with time zone); Type: FUNCTION; Schema: assignment; Owner: -
--

CREATE FUNCTION assignment.create_faculty_assignment(p_actor uuid, p_tenant uuid, p_section uuid, p_subject uuid, p_title text, p_instructions text, p_type text, p_marks numeric, p_due timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_id UUID;
BEGIN
    IF NOT school.can_manage_subject(
        p_actor,p_tenant,p_section,p_subject,
        'ASSIGNMENT_CREATE'
    ) THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF p_title IS NULL
       OR length(trim(p_title)) NOT BETWEEN 3 AND 200
       OR p_instructions IS NULL
       OR length(p_instructions) > 20000
       OR p_type IS NULL
       OR p_type NOT IN (
           'HOMEWORK','PROJECT','PRACTICAL',
           'WORKSHEET','CASE_STUDY'
       )
       OR p_marks IS NULL
       OR p_marks NOT BETWEEN 1 AND 1000
       OR p_due IS NULL
       OR p_due <= CURRENT_TIMESTAMP
    THEN
        RETURN jsonb_build_object('status','INVALID_INPUT');
    END IF;

    INSERT INTO assignment.assignments (
        school_id,
        section_id,
        class_subject_id,
        created_by,
        assignment_title,
        instructions,
        assignment_type,
        total_marks,
        available_from,
        due_date,
        status
    )
    SELECT
        school_id,
        section_id,
        p_subject,
        p_actor,
        trim(p_title),
        p_instructions,
        p_type,
        p_marks,
        CURRENT_TIMESTAMP,
        p_due,
        'PUBLISHED'
    FROM academic.sections
    WHERE section_id = p_section
    RETURNING assignment_id INTO v_id;

    RETURN jsonb_build_object(
        'status','CREATED',
        'assignmentId',v_id
    );
END;
$$;


--
-- TOC entry 491 (class 1255 OID 22430)
-- Name: grade_student_submission(uuid, uuid, uuid, numeric, text); Type: FUNCTION; Schema: assignment; Owner: -
--

CREATE FUNCTION assignment.grade_student_submission(p_actor uuid, p_tenant uuid, p_submission uuid, p_marks numeric, p_feedback text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_row RECORD;
BEGIN

    SELECT
        s.submission_id,
        s.submission_status,
        a.section_id,
        a.class_subject_id,
        a.total_marks
    INTO v_row
    FROM assignment.assignment_submissions s
    JOIN assignment.assignments a
      ON a.assignment_id = s.assignment_id
    JOIN school.student_enrolments e
      ON e.enrolment_id = s.enrolment_id
     AND e.school_id = a.school_id
     AND e.section_id = a.section_id
    JOIN school.schools sc
      ON sc.school_id = a.school_id
    WHERE s.submission_id = p_submission
      AND sc.tenant_id = p_tenant
      AND e.status = 'ACTIVE'
    FOR UPDATE OF s;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status','NOT_FOUND');
    END IF;

    IF NOT school.can_manage_subject(
        p_actor,p_tenant,
        v_row.section_id,
        v_row.class_subject_id,
        'ASSIGNMENT_GRADE'
    ) THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF v_row.submission_status NOT IN (
        'SUBMITTED','LATE','UNDER_REVIEW'
    ) THEN
        RETURN jsonb_build_object('status','INVALID_STATE');
    END IF;

    IF p_marks IS NULL
       OR p_marks NOT BETWEEN 0 AND v_row.total_marks
       OR p_feedback IS NULL
       OR length(p_feedback) > 5000
    THEN
        RETURN jsonb_build_object('status','INVALID_INPUT');
    END IF;

    INSERT INTO assignment.assignment_grades (
        submission_id,
        graded_by,
        obtained_marks,
        total_marks,
        feedback
    )
    VALUES (
        p_submission,
        p_actor,
        p_marks,
        v_row.total_marks,
        p_feedback
    );

    UPDATE assignment.assignment_submissions
    SET submission_status = 'GRADED'
    WHERE submission_id = p_submission;

    RETURN jsonb_build_object(
        'status','GRADED',
        'percentage',
        ROUND(p_marks * 100 / v_row.total_marks,2)
    );
END;
$$;


--
-- TOC entry 489 (class 1255 OID 22424)
-- Name: submit_student_assignment(uuid, uuid, uuid, uuid, text); Type: FUNCTION; Schema: assignment; Owner: -
--

CREATE FUNCTION assignment.submit_student_assignment(p_student uuid, p_tenant uuid, p_enrolment uuid, p_assignment uuid, p_text text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_assignment RECORD;
    v_submission UUID;
    v_status TEXT;
BEGIN

    IF p_text IS NULL
       OR length(trim(p_text)) NOT BETWEEN 1 AND 20000
    THEN
        RETURN jsonb_build_object(
            'status','INVALID_INPUT'
        );
    END IF;

    IF NOT school.can_access_student_enrolment(
        p_student,p_tenant,p_enrolment
    ) OR NOT EXISTS (
        SELECT 1
        FROM school.student_enrolments
        WHERE enrolment_id = p_enrolment
          AND student_id = p_student
    ) OR NOT EXISTS (
        SELECT 1
        FROM identity.user_roles ur
        JOIN identity.roles r
          ON r.role_id = ur.role_id
        JOIN identity.role_permissions rp
          ON rp.role_id = r.role_id
        JOIN identity.permissions p
          ON p.permission_id = rp.permission_id
        WHERE ur.user_id = p_student
          AND r.role_name = 'STUDENT'
          AND ur.scope_type = 'TENANT'
          AND ur.scope_id = p_tenant
          AND p.permission_code = 'ASSIGNMENT_SUBMIT'
    ) THEN
        RETURN jsonb_build_object(
            'status','FORBIDDEN'
        );
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            p_enrolment::text || p_assignment::text,0
        )
    );

    SELECT
        a.*,
        COALESCE(
            ex.extended_due_date,a.due_date
        ) AS effective_due_date
    INTO v_assignment
    FROM assignment.assignments a
    JOIN school.student_enrolments e
      ON e.school_id = a.school_id
     AND e.section_id = a.section_id
    JOIN academic.sections sec
      ON sec.section_id = e.section_id
     AND sec.school_id = e.school_id
     AND sec.academic_year_id = e.academic_year_id
    JOIN academic.class_subjects cs
      ON cs.class_subject_id = a.class_subject_id
     AND cs.class_id = sec.class_id
    LEFT JOIN assignment.assignment_extensions ex
      ON ex.assignment_id = a.assignment_id
     AND ex.enrolment_id = e.enrolment_id
    WHERE a.assignment_id = p_assignment
      AND e.enrolment_id = p_enrolment
      AND e.status = 'ACTIVE'
      AND sec.status = 'ACTIVE'
      AND cs.status = 'ACTIVE'
      AND a.status = 'PUBLISHED'
      AND (
          a.available_from IS NULL
          OR a.available_from <= CURRENT_TIMESTAMP
      )
      AND (
          sec.stream_id IS NULL
          OR EXISTS (
              SELECT 1
              FROM academic.stream_subjects ss
              WHERE ss.stream_id = sec.stream_id
                AND ss.class_subject_id = cs.class_subject_id
                AND ss.status = 'ACTIVE'
          )
      )
      AND (
          a.chapter_id IS NULL
          OR EXISTS (
              SELECT 1
              FROM progression.student_chapter_access ca
              JOIN academic.chapters ch
                ON ch.chapter_id = ca.chapter_id
              JOIN academic.syllabus_versions sv
                ON sv.syllabus_version_id =
                   ch.syllabus_version_id
              WHERE ca.enrolment_id = e.enrolment_id
                AND ca.chapter_id = a.chapter_id
                AND ca.access_status = 'UNLOCKED'
                AND sv.class_subject_id = a.class_subject_id
                AND sv.status = 'PUBLISHED'
                AND ch.status = 'PUBLISHED'
          )
      )
    FOR UPDATE OF a;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'status','NOT_FOUND'
        );
    END IF;

    IF CURRENT_TIMESTAMP > v_assignment.effective_due_date
       AND v_assignment.allow_late_submission IS NOT TRUE
    THEN
        RETURN jsonb_build_object(
            'status','DEADLINE_EXCEEDED'
        );
    END IF;

    IF EXISTS (
        SELECT 1
        FROM assignment.assignment_submissions
        WHERE assignment_id = p_assignment
          AND enrolment_id = p_enrolment
    ) THEN
        RETURN jsonb_build_object(
            'status','ALREADY_SUBMITTED'
        );
    END IF;

    v_status := CASE
        WHEN CURRENT_TIMESTAMP >
             v_assignment.effective_due_date
        THEN 'LATE'
        ELSE 'SUBMITTED'
    END;

    INSERT INTO assignment.assignment_submissions (
        assignment_id,
        enrolment_id,
        attempt_number,
        submission_text,
        submission_status,
        submitted_at
    )
    VALUES (
        p_assignment,
        p_enrolment,
        1,
        trim(p_text),
        v_status,
        CURRENT_TIMESTAMP
    )
    RETURNING submission_id,submission_status
    INTO v_submission,v_status;

    RETURN jsonb_build_object(
        'status',v_status,
        'submissionId',v_submission
    );

END;
$$;


--
-- TOC entry 445 (class 1255 OID 20517)
-- Name: validate_submission(); Type: FUNCTION; Schema: assignment; Owner: -
--

CREATE FUNCTION assignment.validate_submission() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_assignment RECORD;
    v_due_date TIMESTAMPTZ;
BEGIN

    SELECT *
    INTO v_assignment
    FROM assignment.assignments
    WHERE assignment_id = NEW.assignment_id;

    IF NOT EXISTS (
        SELECT 1
        FROM school.student_enrolments
        WHERE enrolment_id = NEW.enrolment_id
          AND section_id = v_assignment.section_id
          AND school_id = v_assignment.school_id
          AND status = 'ACTIVE'
    ) THEN
        RAISE EXCEPTION
            'Student is not eligible for this assignment';
    END IF;

    IF NEW.submission_status IN ('SUBMITTED', 'LATE') THEN

        IF v_assignment.status <> 'PUBLISHED' THEN
            RAISE EXCEPTION 'Assignment is not available';
        END IF;

        IF v_assignment.available_from IS NOT NULL
           AND CURRENT_TIMESTAMP <
               v_assignment.available_from THEN
            RAISE EXCEPTION 'Assignment is not open yet';
        END IF;

        SELECT extended_due_date
        INTO v_due_date
        FROM assignment.assignment_extensions
        WHERE assignment_id = NEW.assignment_id
          AND enrolment_id = NEW.enrolment_id;

        v_due_date := COALESCE(
            v_due_date,
            v_assignment.due_date
        );

        NEW.submitted_at := CURRENT_TIMESTAMP;

        IF NEW.submitted_at > v_due_date THEN

            IF NOT v_assignment.allow_late_submission THEN
                RAISE EXCEPTION 'Assignment deadline exceeded';
            END IF;

            NEW.submission_status := 'LATE';

        ELSE

            NEW.submission_status := 'SUBMITTED';

        END IF;

    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 492 (class 1255 OID 22431)
-- Name: create_subject_session(uuid, uuid, uuid, uuid, date); Type: FUNCTION; Schema: attendance; Owner: -
--

CREATE FUNCTION attendance.create_subject_session(p_actor uuid, p_tenant uuid, p_section uuid, p_subject uuid, p_date date) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_id UUID;
BEGIN

    IF NOT school.can_manage_subject(
        p_actor,p_tenant,p_section,p_subject,
        'ATTENDANCE_MANAGE'
    ) THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF p_date IS NULL
       OR p_date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
    THEN
        RETURN jsonb_build_object('status','INVALID_INPUT');
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            p_section::text ||
            p_subject::text ||
            p_date::text,0
        )
    );

    IF EXISTS (
        SELECT 1
        FROM attendance.attendance_sessions
        WHERE section_id = p_section
          AND class_subject_id = p_subject
          AND attendance_date = p_date
          AND session_type = 'SUBJECT'
          AND status <> 'CANCELLED'
    ) THEN
        RETURN jsonb_build_object('status','ALREADY_EXISTS');
    END IF;

    INSERT INTO attendance.attendance_sessions (
        school_id,
        section_id,
        class_subject_id,
        attendance_date,
        session_type,
        recorded_by,
        status
    )
    SELECT
        school_id,
        section_id,
        p_subject,
        p_date,
        'SUBJECT',
        p_actor,
        'OPEN'
    FROM academic.sections
    WHERE section_id = p_section
    RETURNING attendance_session_id INTO v_id;

    RETURN jsonb_build_object(
        'status','CREATED',
        'sessionId',v_id
    );
END;
$$;


--
-- TOC entry 493 (class 1255 OID 22433)
-- Name: finalize_subject_session(uuid, uuid, uuid); Type: FUNCTION; Schema: attendance; Owner: -
--

CREATE FUNCTION attendance.finalize_subject_session(p_actor uuid, p_tenant uuid, p_session uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_session RECORD;
BEGIN

    SELECT ats.*
    INTO v_session
    FROM attendance.attendance_sessions ats
    JOIN school.schools sc
      ON sc.school_id = ats.school_id
    WHERE ats.attendance_session_id = p_session
      AND sc.tenant_id = p_tenant
    FOR UPDATE OF ats;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status','NOT_FOUND');
    END IF;

    IF NOT school.can_manage_subject(
        p_actor,p_tenant,
        v_session.section_id,
        v_session.class_subject_id,
        'ATTENDANCE_MANAGE'
    ) THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF v_session.status <> 'OPEN' THEN
        RETURN jsonb_build_object('status','INVALID_STATE');
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM attendance.attendance_records
        WHERE attendance_session_id = p_session
    ) OR EXISTS (
        SELECT 1
        FROM school.student_enrolments e
        WHERE e.section_id = v_session.section_id
          AND e.school_id = v_session.school_id
          AND e.status = 'ACTIVE'
          AND NOT EXISTS (
              SELECT 1
              FROM attendance.attendance_records ar
              WHERE ar.attendance_session_id = p_session
                AND ar.enrolment_id = e.enrolment_id
          )
    ) THEN
        RETURN jsonb_build_object('status','INCOMPLETE');
    END IF;

    UPDATE attendance.attendance_sessions
    SET status = 'FINALIZED'
    WHERE attendance_session_id = p_session;

    RETURN jsonb_build_object('status','FINALIZED');
END;
$$;


--
-- TOC entry 494 (class 1255 OID 22432)
-- Name: mark_student_attendance(uuid, uuid, uuid, uuid, text); Type: FUNCTION; Schema: attendance; Owner: -
--

CREATE FUNCTION attendance.mark_student_attendance(p_actor uuid, p_tenant uuid, p_session uuid, p_enrolment uuid, p_status text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_session RECORD;
BEGIN

    SELECT ats.*
    INTO v_session
    FROM attendance.attendance_sessions ats
    JOIN school.schools sc
      ON sc.school_id = ats.school_id
    WHERE ats.attendance_session_id = p_session
      AND sc.tenant_id = p_tenant
    FOR UPDATE OF ats;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status','NOT_FOUND');
    END IF;

    IF NOT school.can_manage_subject(
        p_actor,p_tenant,
        v_session.section_id,
        v_session.class_subject_id,
        'ATTENDANCE_MANAGE'
    ) THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF v_session.status <> 'OPEN' THEN
        RETURN jsonb_build_object('status','INVALID_STATE');
    END IF;

    IF p_status IS NULL OR p_status NOT IN (
        'PRESENT','ABSENT','LATE','EXCUSED','HALF_DAY'
    ) THEN
        RETURN jsonb_build_object('status','INVALID_INPUT');
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM school.student_enrolments e
        JOIN identity.users u
          ON u.user_id = e.student_id
        WHERE e.enrolment_id = p_enrolment
          AND e.section_id = v_session.section_id
          AND e.school_id = v_session.school_id
          AND e.status = 'ACTIVE'
          AND u.tenant_id = p_tenant
    ) THEN
        RETURN jsonb_build_object('status','NOT_FOUND');
    END IF;

    INSERT INTO attendance.attendance_records (
        attendance_session_id,
        enrolment_id,
        attendance_status
    )
    VALUES (
        p_session,
        p_enrolment,
        p_status
    )
    ON CONFLICT (
        attendance_session_id,enrolment_id
    )
    DO UPDATE SET
        attendance_status = EXCLUDED.attendance_status,
        recorded_at = CURRENT_TIMESTAMP;

    RETURN jsonb_build_object('status','RECORDED');
END;
$$;


--
-- TOC entry 446 (class 1255 OID 20519)
-- Name: validate_attendance(); Type: FUNCTION; Schema: attendance; Owner: -
--

CREATE FUNCTION attendance.validate_attendance() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM attendance.attendance_sessions ats
        JOIN school.student_enrolments se
          ON se.section_id = ats.section_id
         AND se.school_id = ats.school_id
        WHERE ats.attendance_session_id =
              NEW.attendance_session_id
          AND se.enrolment_id = NEW.enrolment_id
          AND se.status = 'ACTIVE'
    ) THEN

        RAISE EXCEPTION
            'Student does not belong to the attendance section';

    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 466 (class 1255 OID 20479)
-- Name: log_database_changes(); Type: FUNCTION; Schema: audit; Owner: -
--

CREATE FUNCTION audit.log_database_changes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE
    v_old_data JSONB;
    v_new_data JSONB;

    v_sensitive_fields TEXT[] := ARRAY[
        'password',
        'password_hash',
        'token',
        'token_hash',
        'access_token',
        'refresh_token',
        'refresh_token_hash',
        'reset_token',
        'verification_token',
        'api_key',
        'api_secret',
        'secret_key',
        'otp',
        'otp_hash'
    ];

BEGIN

    IF TG_OP IN ('UPDATE', 'DELETE') THEN

        v_old_data :=
            TO_JSONB(OLD) - v_sensitive_fields;

    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN

        v_new_data :=
            TO_JSONB(NEW) - v_sensitive_fields;

    END IF;

    INSERT INTO audit.database_change_logs (
        schema_name,
        table_name,
        operation,
        old_data,
        new_data,
        database_user
    )
    VALUES (
        TG_TABLE_SCHEMA,
        TG_TABLE_NAME,
        TG_OP,
        v_old_data,
        v_new_data,
        SESSION_USER
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;

END;

$$;


--
-- TOC entry 442 (class 1255 OID 20489)
-- Name: set_updated_at(); Type: FUNCTION; Schema: audit; Owner: -
--

CREATE FUNCTION audit.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.updated_at := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;


--
-- TOC entry 447 (class 1255 OID 20521)
-- Name: create_notification(uuid, character varying, character varying, text); Type: FUNCTION; Schema: communication; Owner: -
--

CREATE FUNCTION communication.create_notification(p_user_id uuid, p_type character varying, p_title character varying, p_message text) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_notification_id UUID;
BEGIN

    INSERT INTO communication.notifications (
        user_id,
        notification_type,
        title,
        message
    )
    VALUES (
        p_user_id,
        p_type,
        p_title,
        p_message
    )
    RETURNING notification_id
    INTO v_notification_id;

    RETURN v_notification_id;

END;
$$;


--
-- TOC entry 455 (class 1255 OID 20979)
-- Name: auto_process_result(); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.auto_process_result() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN

    IF NEW.result_status IN ('FINALIZED', 'PUBLISHED') THEN

        PERFORM gamification.process_result(
            NEW.result_id
        );

    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 458 (class 1255 OID 20974)
-- Name: can_attempt_assessment(uuid, uuid); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.can_attempt_assessment(p_enrolment_id uuid, p_assessment_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_adventure UUID;
    v_checkpoint UUID;
    v_gate UUID;
BEGIN

    SELECT p.adventure_id, c.checkpoint_id
    INTO v_adventure, v_checkpoint
    FROM gamification.adventure_checkpoints c
    JOIN gamification.adventure_paths p
      ON p.path_id = c.path_id
    WHERE c.assessment_id = p_assessment_id;

    IF FOUND THEN

        RETURN gamification.is_student_eligible(
            p_enrolment_id, v_adventure
        )
        AND EXISTS (
            SELECT 1
            FROM gamification.student_checkpoint_progress
            WHERE enrolment_id = p_enrolment_id
              AND checkpoint_id = v_checkpoint
              AND progress_status IN (
                  'UNLOCKED',
                  'IN_PROGRESS',
                  'REVISION_REQUIRED',
                  'COMPLETED'
              )
        )
        AND EXISTS (
            SELECT 1
            FROM assessment.assessments a
            JOIN school.student_enrolments se
              ON se.enrolment_id = p_enrolment_id
            WHERE a.assessment_id = p_assessment_id
              AND a.status = 'PUBLISHED'
              AND (
                  a.school_id IS NULL
                  OR a.school_id = se.school_id
              )
        );

    END IF;

    SELECT adventure_id, gate_id
    INTO v_adventure, v_gate
    FROM gamification.treasure_gates
    WHERE final_assessment_id = p_assessment_id;

    IF FOUND THEN

        RETURN gamification.is_student_eligible(
            p_enrolment_id, v_adventure
        )
        AND gamification.has_all_keys(
            p_enrolment_id, v_adventure
        )
        AND EXISTS (
            SELECT 1
            FROM gamification.student_gate_access
            WHERE enrolment_id = p_enrolment_id
              AND gate_id = v_gate
              AND access_status IN ('UNLOCKED', 'COMPLETED')
        )
        AND EXISTS (
            SELECT 1
            FROM assessment.assessments a
            JOIN school.student_enrolments se
              ON se.enrolment_id = p_enrolment_id
            WHERE a.assessment_id = p_assessment_id
              AND a.status = 'PUBLISHED'
              AND (
                  a.school_id IS NULL
                  OR a.school_id = se.school_id
              )
        );

    END IF;

    -- Unmapped final assessments must remain inaccessible.

    RETURN NOT EXISTS (
        SELECT 1
        FROM assessment.assessments
        WHERE assessment_id = p_assessment_id
          AND is_final_course_assessment
    );

END;
$$;


--
-- TOC entry 473 (class 1255 OID 20975)
-- Name: guard_assessment_attempt(); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.guard_assessment_attempt() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN

    PERFORM 1
    FROM school.student_enrolments
    WHERE enrolment_id = NEW.enrolment_id
    FOR UPDATE;

    IF NOT gamification.can_attempt_assessment(
        NEW.enrolment_id,
        NEW.assessment_id
    ) THEN
        RAISE EXCEPTION
            'Assessment locked: complete required checkpoints or collect all keys';
    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 461 (class 1255 OID 20991)
-- Name: guard_assessment_mapping(); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.guard_assessment_mapping() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN

    IF TG_TABLE_NAME = 'adventure_checkpoints' THEN

        PERFORM pg_advisory_xact_lock(
            hashtextextended(NEW.assessment_id::text, 0)
        );

        IF EXISTS (
            SELECT 1
            FROM gamification.treasure_gates
            WHERE final_assessment_id = NEW.assessment_id
        ) THEN
            RAISE EXCEPTION
                'Assessment already assigned to treasure gate';
        END IF;

    ELSIF TG_TABLE_NAME = 'treasure_gates' THEN

        PERFORM pg_advisory_xact_lock(
            hashtextextended(
                NEW.final_assessment_id::text, 0
            )
        );

        IF EXISTS (
            SELECT 1
            FROM gamification.adventure_checkpoints
            WHERE assessment_id = NEW.final_assessment_id
        ) THEN
            RAISE EXCEPTION
                'Assessment already assigned to checkpoint';
        END IF;

    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 471 (class 1255 OID 20973)
-- Name: has_all_keys(uuid, uuid); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.has_all_keys(p_enrolment_id uuid, p_adventure_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT
        EXISTS (
            SELECT 1
            FROM gamification.adventure_paths
            WHERE adventure_id = p_adventure_id
        )
        AND NOT EXISTS (
            SELECT 1
            FROM gamification.adventure_paths p
            WHERE p.adventure_id = p_adventure_id
              AND NOT EXISTS (
                  SELECT 1
                  FROM gamification.unit_keys k
                  JOIN gamification.student_collected_keys sk
                    ON sk.key_id = k.key_id
                  WHERE k.path_id = p.path_id
                    AND sk.enrolment_id = p_enrolment_id
              )
        );
$$;


--
-- TOC entry 467 (class 1255 OID 20968)
-- Name: is_score_passed(numeric, numeric, numeric, boolean); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.is_score_passed(p_obtained_marks numeric, p_total_marks numeric, p_threshold numeric DEFAULT 70, p_strict boolean DEFAULT true) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    AS $$
BEGIN

    IF p_obtained_marks IS NULL
       OR p_total_marks IS NULL
       OR p_threshold IS NULL
       OR p_strict IS NULL
       OR p_total_marks <= 0
       OR p_obtained_marks < 0
       OR p_obtained_marks > p_total_marks
       OR p_threshold < 0
       OR p_threshold > 100
    THEN
        RETURN FALSE;
    END IF;

    IF p_strict THEN

        RETURN p_obtained_marks * 100
             > p_total_marks * p_threshold;

    ELSE

        RETURN p_obtained_marks * 100
             >= p_total_marks * p_threshold;

    END IF;

END;
$$;


--
-- TOC entry 474 (class 1255 OID 20969)
-- Name: is_student_eligible(uuid, uuid); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.is_student_eligible(p_enrolment_id uuid, p_adventure_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM school.student_enrolments se
        JOIN academic.sections sec
          ON sec.section_id = se.section_id
         AND sec.school_id = se.school_id
         AND sec.academic_year_id = se.academic_year_id
        JOIN academic.class_subjects cs
          ON cs.class_id = sec.class_id
        JOIN academic.syllabus_versions sv
          ON sv.class_subject_id = cs.class_subject_id
        JOIN gamification.adventures a
          ON a.syllabus_version_id = sv.syllabus_version_id
        JOIN identity.users u
          ON u.user_id = se.student_id
        JOIN school.schools s
          ON s.school_id = se.school_id
        WHERE se.enrolment_id = p_enrolment_id
          AND a.adventure_id = p_adventure_id
          AND se.status = 'ACTIVE'
          AND sv.status = 'PUBLISHED'
          AND a.status = 'PUBLISHED'
          AND u.tenant_id = s.tenant_id
          AND se.campus_id IS NOT DISTINCT FROM sec.campus_id
          AND (
              sec.stream_id IS NULL
              OR EXISTS (
                  SELECT 1
                  FROM academic.stream_subjects ss
                  WHERE ss.stream_id = sec.stream_id
                    AND ss.class_subject_id = cs.class_subject_id
                    AND ss.class_id = sec.class_id
                    AND ss.status = 'ACTIVE'
              )
          )
    );
$$;


--
-- TOC entry 417 (class 1255 OID 20977)
-- Name: process_result(uuid); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.process_result(p_result_id uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    r RECORD;
    c RECORD;
    g RECORD;
    v_threshold NUMERIC;
    v_next_checkpoint UUID;
    v_passed BOOLEAN;
BEGIN

    SELECT
        ar.result_id,
        ar.obtained_marks,
        ar.total_marks,
        ar.result_status,
        aa.enrolment_id,
        aa.assessment_id,
        aa.attempt_status,
        a.total_marks AS configured_marks
    INTO r
    FROM assessment.assessment_results ar
    JOIN assessment.assessment_attempts aa
      ON aa.attempt_id = ar.attempt_id
    JOIN assessment.assessments a
      ON a.assessment_id = aa.assessment_id
    WHERE ar.result_id = p_result_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF r.result_status NOT IN ('FINALIZED', 'PUBLISHED')
       OR r.attempt_status <> 'EVALUATED' THEN
        RETURN;
    END IF;

    -- Find topic or unit checkpoint.

    SELECT
        cp.*,
        p.adventure_id,
        p.path_order,
        a.topic_pass_percentage,
        a.unit_pass_percentage,
        a.strict_threshold
    INTO c
    FROM gamification.adventure_checkpoints cp
    JOIN gamification.adventure_paths p
      ON p.path_id = cp.path_id
    JOIN gamification.adventures a
      ON a.adventure_id = p.adventure_id
    WHERE cp.assessment_id = r.assessment_id;

    IF FOUND THEN

        PERFORM 1
        FROM school.student_enrolments
        WHERE enrolment_id = r.enrolment_id
        FOR UPDATE;

        IF r.total_marks <> r.configured_marks THEN
            RAISE EXCEPTION 'Assessment total marks mismatch';
        END IF;

        IF NOT gamification.can_attempt_assessment(
            r.enrolment_id, r.assessment_id
        ) THEN
            RAISE EXCEPTION 'Checkpoint is locked';
        END IF;

        v_threshold := CASE
            WHEN c.checkpoint_type = 'TOPIC_QUIZ'
            THEN c.topic_pass_percentage
            ELSE c.unit_pass_percentage
        END;

        v_passed := gamification.is_score_passed(
            r.obtained_marks,
            r.total_marks,
            v_threshold,
            c.strict_threshold
        );

        -- Preserve completed checkpoints on later retries.

        UPDATE gamification.student_checkpoint_progress
        SET
            best_percentage = GREATEST(
                best_percentage,
                r.obtained_marks * 100.0 / r.total_marks
            ),
            attempts_count = (
                SELECT COUNT(*)
                FROM assessment.assessment_attempts aa
                WHERE aa.enrolment_id = r.enrolment_id
                  AND aa.assessment_id = r.assessment_id
            ),
            updated_at = CURRENT_TIMESTAMP
        WHERE enrolment_id = r.enrolment_id
          AND checkpoint_id = c.checkpoint_id;

        IF EXISTS (
            SELECT 1
            FROM gamification.student_checkpoint_progress
            WHERE enrolment_id = r.enrolment_id
              AND checkpoint_id = c.checkpoint_id
              AND progress_status = 'COMPLETED'
        ) THEN
            RETURN;
        END IF;

        IF NOT v_passed THEN

            UPDATE gamification.student_checkpoint_progress
            SET progress_status =
                CASE
                    WHEN r.obtained_marks * 100
                         < r.total_marks * v_threshold
                    THEN 'REVISION_REQUIRED'
                    ELSE 'UNLOCKED'
                END,
                updated_at = CURRENT_TIMESTAMP
            WHERE enrolment_id = r.enrolment_id
              AND checkpoint_id = c.checkpoint_id;

            RETURN;

        END IF;

        -- Complete successful checkpoint.

        UPDATE gamification.student_checkpoint_progress
        SET progress_status = 'COMPLETED',
            successful_result_id = p_result_id,
            completed_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE enrolment_id = r.enrolment_id
          AND checkpoint_id = c.checkpoint_id;

        -- Award key after passing unit assessment.

        IF c.checkpoint_type = 'UNIT_ASSESSMENT' THEN

            IF EXISTS (
                SELECT 1
                FROM gamification.adventure_checkpoints cp
                WHERE cp.path_id = c.path_id
                  AND cp.checkpoint_type = 'TOPIC_QUIZ'
                  AND NOT EXISTS (
                      SELECT 1
                      FROM gamification.student_checkpoint_progress sp
                      WHERE sp.checkpoint_id = cp.checkpoint_id
                        AND sp.enrolment_id = r.enrolment_id
                        AND sp.progress_status = 'COMPLETED'
                  )
            ) THEN
                RAISE EXCEPTION 'All topic quizzes must be completed';
            END IF;

            INSERT INTO gamification.student_collected_keys (
                enrolment_id,
                key_id,
                earned_result_id
            )
            SELECT
                r.enrolment_id,
                key_id,
                p_result_id
            FROM gamification.unit_keys
            WHERE path_id = c.path_id
            ON CONFLICT (enrolment_id, key_id)
            DO NOTHING;

        END IF;

        -- Find next checkpoint across all units.

        SELECT cp.checkpoint_id
        INTO v_next_checkpoint
        FROM gamification.adventure_checkpoints cp
        JOIN gamification.adventure_paths p
          ON p.path_id = cp.path_id
        WHERE p.adventure_id = c.adventure_id
          AND (
              p.path_order > c.path_order
              OR (
                  p.path_order = c.path_order
                  AND cp.checkpoint_order > c.checkpoint_order
              )
          )
        ORDER BY p.path_order, cp.checkpoint_order
        LIMIT 1;

        IF v_next_checkpoint IS NOT NULL THEN

            UPDATE gamification.student_checkpoint_progress
            SET progress_status = 'UNLOCKED',
                unlocked_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE enrolment_id = r.enrolment_id
              AND checkpoint_id = v_next_checkpoint
              AND progress_status = 'LOCKED';

        END IF;

        -- Open treasure gate only after collecting every key.

        IF gamification.has_all_keys(
            r.enrolment_id, c.adventure_id
        ) THEN

            UPDATE gamification.student_gate_access ga
            SET access_status = 'UNLOCKED',
                unlocked_at = CURRENT_TIMESTAMP
            FROM gamification.treasure_gates tg
            WHERE tg.gate_id = ga.gate_id
              AND tg.adventure_id = c.adventure_id
              AND ga.enrolment_id = r.enrolment_id
              AND ga.access_status = 'LOCKED';

            UPDATE gamification.student_adventure_progress
            SET adventure_status = 'FINAL_GATE_UNLOCKED',
                updated_at = CURRENT_TIMESTAMP
            WHERE enrolment_id = r.enrolment_id
              AND adventure_id = c.adventure_id
              AND adventure_status <> 'COMPLETED';

        END IF;

        RETURN;

    END IF;

    -- =================================================
    -- FINAL TREASURE ASSESSMENT PROCESSING
    -- =================================================

    SELECT
        tg.*,
        a.final_pass_percentage,
        a.strict_threshold
    INTO g
    FROM gamification.treasure_gates tg
    JOIN gamification.adventures a
      ON a.adventure_id = tg.adventure_id
    WHERE tg.final_assessment_id = r.assessment_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    PERFORM 1
    FROM school.student_enrolments
    WHERE enrolment_id = r.enrolment_id
    FOR UPDATE;

    IF r.total_marks <> r.configured_marks THEN
        RAISE EXCEPTION 'Final assessment total marks mismatch';
    END IF;

    IF NOT gamification.can_attempt_assessment(
        r.enrolment_id, r.assessment_id
    ) THEN
        RAISE EXCEPTION 'Final treasure gate is locked';
    END IF;

    IF NOT gamification.is_score_passed(
        r.obtained_marks,
        r.total_marks,
        g.final_pass_percentage,
        g.strict_threshold
    ) THEN
        RETURN;
    END IF;

    -- Complete treasure gate.

    UPDATE gamification.student_gate_access
    SET access_status = 'COMPLETED',
        successful_result_id = p_result_id,
        completed_at = CURRENT_TIMESTAMP
    WHERE enrolment_id = r.enrolment_id
      AND gate_id = g.gate_id
      AND access_status = 'UNLOCKED';

    -- Award treasure badge.

    INSERT INTO gamification.student_badges (
        enrolment_id,
        badge_id,
        earned_result_id
    )
    SELECT
        r.enrolment_id,
        badge_id,
        p_result_id
    FROM gamification.badges
    WHERE adventure_id = g.adventure_id
      AND badge_type = 'COURSE_COMPLETION'
    ON CONFLICT (enrolment_id, badge_id)
    DO NOTHING;

    -- Mark adventure completed.

    UPDATE gamification.student_adventure_progress
    SET adventure_status = 'COMPLETED',
        completed_at = COALESCE(
            completed_at, CURRENT_TIMESTAMP
        ),
        updated_at = CURRENT_TIMESTAMP
    WHERE enrolment_id = r.enrolment_id
      AND adventure_id = g.adventure_id;

END;
$$;


--
-- TOC entry 464 (class 1255 OID 20998)
-- Name: protect_adventure_configuration(); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.protect_adventure_configuration() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_old_adventure UUID;
    v_new_adventure UUID;
    v_adventure UUID;
    v_status VARCHAR;
BEGIN

    IF TG_TABLE_NAME IN (
        'adventure_checkpoints',
        'unit_keys'
    ) THEN

        IF TG_OP <> 'INSERT' THEN

            SELECT adventure_id
            INTO v_old_adventure
            FROM gamification.adventure_paths
            WHERE path_id = OLD.path_id;

        END IF;

        IF TG_OP <> 'DELETE' THEN

            SELECT adventure_id
            INTO v_new_adventure
            FROM gamification.adventure_paths
            WHERE path_id = NEW.path_id;

        END IF;

    ELSE

        IF TG_OP <> 'INSERT' THEN
            v_old_adventure := OLD.adventure_id;
        END IF;

        IF TG_OP <> 'DELETE' THEN
            v_new_adventure := NEW.adventure_id;
        END IF;

    END IF;

    FOR v_adventure IN

        SELECT DISTINCT x
        FROM unnest(
            ARRAY[v_old_adventure, v_new_adventure]
        ) AS ids(x)
        WHERE x IS NOT NULL
        ORDER BY x

    LOOP

        SELECT status
        INTO v_status
        FROM gamification.adventures
        WHERE adventure_id = v_adventure
        FOR UPDATE;

        IF v_status IN ('PUBLISHED', 'ARCHIVED') THEN

            RAISE EXCEPTION
                'Published adventure configuration is protected';

        END IF;

    END LOOP;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 472 (class 1255 OID 20996)
-- Name: protect_published_adventure(); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.protect_published_adventure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN

    IF OLD.status IN ('PUBLISHED', 'ARCHIVED') THEN

        IF TG_OP = 'DELETE' THEN

            RAISE EXCEPTION
                'Published or archived adventures cannot be deleted';

        END IF;

        IF NEW.syllabus_version_id
                IS DISTINCT FROM OLD.syllabus_version_id
           OR NEW.topic_pass_percentage
                IS DISTINCT FROM OLD.topic_pass_percentage
           OR NEW.unit_pass_percentage
                IS DISTINCT FROM OLD.unit_pass_percentage
           OR NEW.final_pass_percentage
                IS DISTINCT FROM OLD.final_pass_percentage
           OR NEW.strict_threshold
                IS DISTINCT FROM OLD.strict_threshold
           OR NEW.status = 'DRAFT'
           OR (
               OLD.status = 'ARCHIVED'
               AND NEW.status <> 'ARCHIVED'
           )
        THEN

            RAISE EXCEPTION
                'Published adventure rules cannot be modified';

        END IF;

    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 456 (class 1255 OID 20972)
-- Name: start_adventure(uuid, uuid); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.start_adventure(p_enrolment_id uuid, p_adventure_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_first_checkpoint UUID;
BEGIN

    PERFORM 1
    FROM school.student_enrolments
    WHERE enrolment_id = p_enrolment_id
    FOR UPDATE;

    IF NOT gamification.is_student_eligible(
        p_enrolment_id, p_adventure_id
    ) THEN
        RAISE EXCEPTION 'Student is not eligible for adventure';
    END IF;

    PERFORM gamification.validate_adventure(p_adventure_id);

    INSERT INTO gamification.student_adventure_progress (
        enrolment_id,
        adventure_id,
        adventure_status,
        started_at
    )
    VALUES (
        p_enrolment_id,
        p_adventure_id,
        'IN_PROGRESS',
        CURRENT_TIMESTAMP
    )
    ON CONFLICT (enrolment_id, adventure_id)
    DO NOTHING;

    SELECT c.checkpoint_id
    INTO STRICT v_first_checkpoint
    FROM gamification.adventure_checkpoints c
    JOIN gamification.adventure_paths p
      ON p.path_id = c.path_id
    WHERE p.adventure_id = p_adventure_id
    ORDER BY p.path_order, c.checkpoint_order
    LIMIT 1;

    INSERT INTO gamification.student_checkpoint_progress (
        enrolment_id,
        checkpoint_id,
        progress_status,
        unlocked_at
    )
    SELECT
        p_enrolment_id,
        c.checkpoint_id,
        CASE
            WHEN c.checkpoint_id = v_first_checkpoint
            THEN 'UNLOCKED'
            ELSE 'LOCKED'
        END,
        CASE
            WHEN c.checkpoint_id = v_first_checkpoint
            THEN CURRENT_TIMESTAMP
            ELSE NULL
        END
    FROM gamification.adventure_checkpoints c
    JOIN gamification.adventure_paths p
      ON p.path_id = c.path_id
    WHERE p.adventure_id = p_adventure_id
    ON CONFLICT (enrolment_id, checkpoint_id)
    DO NOTHING;

    INSERT INTO gamification.student_gate_access (
        enrolment_id,
        gate_id,
        access_status
    )
    SELECT
        p_enrolment_id,
        gate_id,
        'LOCKED'
    FROM gamification.treasure_gates
    WHERE adventure_id = p_adventure_id
    ON CONFLICT (enrolment_id, gate_id)
    DO NOTHING;

    RETURN TRUE;

END;
$$;


--
-- TOC entry 424 (class 1255 OID 22397)
-- Name: start_student_game(uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.start_student_game(p_student_id uuid, p_tenant_id uuid, p_enrolment_id uuid, p_adventure_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

BEGIN

    IF NOT gamification.student_game_access(
        p_student_id,
        p_tenant_id,
        p_enrolment_id,
        p_adventure_id
    ) THEN

        RETURN jsonb_build_object(
            'status', 'NOT_FOUND'
        );

    END IF;

    PERFORM gamification.start_adventure(
        p_enrolment_id,
        p_adventure_id
    );

    RETURN jsonb_build_object(
        'status', 'SUCCESS',
        'enrolmentId', p_enrolment_id,
        'adventureId', p_adventure_id
    );

END;

$$;


--
-- TOC entry 475 (class 1255 OID 22396)
-- Name: student_game_access(uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.student_game_access(p_student_id uuid, p_tenant_id uuid, p_enrolment_id uuid, p_adventure_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

SELECT EXISTS (
    SELECT 1
    FROM school.student_enrolments e

    JOIN school.schools sc
        ON sc.school_id = e.school_id

    JOIN identity.users usr
        ON usr.user_id = e.student_id
        AND usr.tenant_id = sc.tenant_id

    JOIN identity.tenants tn
        ON tn.tenant_id = sc.tenant_id

    WHERE e.enrolment_id = p_enrolment_id
      AND e.student_id = p_student_id
      AND sc.tenant_id = p_tenant_id
      AND e.status = 'ACTIVE'
      AND sc.status = 'ACTIVE'
      AND usr.account_status = 'ACTIVE'
      AND tn.status = 'ACTIVE'
      AND gamification.is_student_eligible(
          e.enrolment_id,
          p_adventure_id
      )
);

$$;


--
-- TOC entry 460 (class 1255 OID 20970)
-- Name: validate_adventure(uuid); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.validate_adventure(p_adventure_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_syllabus UUID;
    v_final UUID;
BEGIN

    SELECT syllabus_version_id
    INTO STRICT v_syllabus
    FROM gamification.adventures
    WHERE adventure_id = p_adventure_id;

    -- Every published unit must have a path.

    IF NOT EXISTS (
        SELECT 1
        FROM academic.units
        WHERE syllabus_version_id = v_syllabus
          AND status = 'PUBLISHED'
    ) THEN
        RAISE EXCEPTION 'No published units available';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM academic.units u
        WHERE u.syllabus_version_id = v_syllabus
          AND u.status = 'PUBLISHED'
          AND NOT EXISTS (
              SELECT 1
              FROM gamification.adventure_paths p
              WHERE p.adventure_id = p_adventure_id
                AND p.unit_id = u.unit_id
          )
    ) THEN
        RAISE EXCEPTION 'Adventure is missing unit paths';
    END IF;

    -- Paths must belong to the same syllabus.

    IF EXISTS (
        SELECT 1
        FROM gamification.adventure_paths p
        JOIN academic.units u
          ON u.unit_id = p.unit_id
        WHERE p.adventure_id = p_adventure_id
          AND (
              u.syllabus_version_id <> v_syllabus
              OR u.status <> 'PUBLISHED'
          )
    ) THEN
        RAISE EXCEPTION 'Invalid adventure unit mapping';
    END IF;

    -- Each unit must have a key and unit assessment.

    IF EXISTS (
        SELECT 1
        FROM gamification.adventure_paths p
        WHERE p.adventure_id = p_adventure_id
          AND (
              NOT EXISTS (
                  SELECT 1
                  FROM gamification.unit_keys k
                  WHERE k.path_id = p.path_id
              )
              OR NOT EXISTS (
                  SELECT 1
                  FROM gamification.adventure_checkpoints c
                  WHERE c.path_id = p.path_id
                    AND c.checkpoint_type = 'UNIT_ASSESSMENT'
              )
              OR NOT EXISTS (
                  SELECT 1
                  FROM gamification.adventure_checkpoints c
                  WHERE c.path_id = p.path_id
                    AND c.checkpoint_type = 'TOPIC_QUIZ'
              )
          )
    ) THEN
        RAISE EXCEPTION
            'Each unit requires topic quizzes, assessment and key';
    END IF;

    -- Every published topic must have a checkpoint.

    IF EXISTS (
        SELECT 1
        FROM gamification.adventure_paths p
        JOIN academic.chapters ch
          ON ch.unit_id = p.unit_id
        JOIN academic.topics t
          ON t.chapter_id = ch.chapter_id
        WHERE p.adventure_id = p_adventure_id
          AND ch.status = 'PUBLISHED'
          AND t.status = 'PUBLISHED'
          AND NOT EXISTS (
              SELECT 1
              FROM gamification.adventure_checkpoints c
              WHERE c.path_id = p.path_id
                AND c.topic_id = t.topic_id
          )
    ) THEN
        RAISE EXCEPTION 'Published topic checkpoint missing';
    END IF;

    -- Validate checkpoint assessment mappings.

    IF EXISTS (
        SELECT 1
        FROM gamification.adventure_checkpoints c
        JOIN gamification.adventure_paths p
          ON p.path_id = c.path_id
        JOIN assessment.assessments a
          ON a.assessment_id = c.assessment_id
        LEFT JOIN academic.topics t
          ON t.topic_id = c.topic_id
        LEFT JOIN academic.chapters ch
          ON ch.chapter_id = t.chapter_id
        WHERE p.adventure_id = p_adventure_id
          AND (
              a.syllabus_version_id <> v_syllabus
              OR a.status <> 'PUBLISHED'
              OR a.is_progression_assessment
              OR a.is_final_course_assessment
              OR a.unit_id IS DISTINCT FROM p.unit_id
              OR (
                  c.checkpoint_type = 'TOPIC_QUIZ'
                  AND (
                      a.topic_id IS DISTINCT FROM c.topic_id
                      OR ch.unit_id IS DISTINCT FROM p.unit_id
                      OR a.assessment_type <> 'TOPIC_TEST'
                      OR t.status <> 'PUBLISHED'
                      OR ch.status <> 'PUBLISHED'
                  )
              )
              OR (
                  c.checkpoint_type = 'UNIT_ASSESSMENT'
                  AND (
                      a.topic_id IS NOT NULL
                      OR a.assessment_type <> 'UNIT_TEST'
                  )
              )
          )
    ) THEN
        RAISE EXCEPTION 'Invalid checkpoint assessment mapping';
    END IF;

    -- Unit assessment must be the last checkpoint.

    IF EXISTS (
        SELECT 1
        FROM gamification.adventure_checkpoints c
        JOIN gamification.adventure_paths p
          ON p.path_id = c.path_id
        WHERE p.adventure_id = p_adventure_id
          AND c.checkpoint_type = 'UNIT_ASSESSMENT'
          AND EXISTS (
              SELECT 1
              FROM gamification.adventure_checkpoints x
              WHERE x.path_id = c.path_id
                AND x.checkpoint_order > c.checkpoint_order
          )
    ) THEN
        RAISE EXCEPTION
            'Unit assessment must be the last checkpoint';
    END IF;

    -- Validate final treasure assessment.

    SELECT final_assessment_id
    INTO v_final
    FROM gamification.treasure_gates
    WHERE adventure_id = p_adventure_id;

    IF v_final IS NULL THEN
        RAISE EXCEPTION 'Final treasure gate missing';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM assessment.assessments a
        WHERE a.assessment_id = v_final
          AND a.syllabus_version_id = v_syllabus
          AND a.is_final_course_assessment
          AND NOT a.is_progression_assessment
          AND a.status = 'PUBLISHED'
          AND a.topic_id IS NULL
          AND a.unit_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Invalid final course assessment';
    END IF;

    -- Final assessment must contain questions from every unit.

    IF EXISTS (
        SELECT 1
        FROM gamification.adventure_paths p
        WHERE p.adventure_id = p_adventure_id
          AND NOT EXISTS (
              SELECT 1
              FROM assessment.assessment_questions aq
              JOIN assessment.questions q
                ON q.question_id = aq.question_id
              JOIN academic.chapters ch
                ON ch.chapter_id = q.chapter_id
              WHERE aq.assessment_id = v_final
                AND ch.unit_id = p.unit_id
          )
    ) THEN
        RAISE EXCEPTION
            'Final assessment does not cover every unit';
    END IF;

    -- A course completion badge must exist.

    IF NOT EXISTS (
        SELECT 1
        FROM gamification.badges
        WHERE adventure_id = p_adventure_id
          AND badge_type = 'COURSE_COMPLETION'
    ) THEN
        RAISE EXCEPTION 'Course completion badge missing';
    END IF;

    RETURN TRUE;

END;
$$;


--
-- TOC entry 457 (class 1255 OID 20994)
-- Name: validate_adventure_publication(); Type: FUNCTION; Schema: gamification; Owner: -
--

CREATE FUNCTION gamification.validate_adventure_publication() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN

    IF NEW.status = 'PUBLISHED' THEN

        PERFORM gamification.validate_adventure(
            NEW.adventure_id
        );

    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 501 (class 1255 OID 22434)
-- Name: admin_change_user_status(uuid, uuid, uuid, text); Type: FUNCTION; Schema: identity; Owner: -
--

CREATE FUNCTION identity.admin_change_user_status(p_actor uuid, p_tenant uuid, p_user uuid, p_status text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM identity.users u
        JOIN identity.tenants t
          ON t.tenant_id = u.tenant_id
        JOIN identity.user_roles ur
          ON ur.user_id = u.user_id
        JOIN identity.roles r
          ON r.role_id = ur.role_id
        JOIN identity.role_permissions rp
          ON rp.role_id = r.role_id
        JOIN identity.permissions p
          ON p.permission_id = rp.permission_id
        WHERE u.user_id = p_actor
          AND u.tenant_id = p_tenant
          AND u.account_status = 'ACTIVE'
          AND t.status = 'ACTIVE'
          AND r.role_name = 'SCHOOL_ADMIN'
          AND ur.scope_type = 'TENANT'
          AND ur.scope_id = p_tenant
          AND p.permission_code = 'USER_UPDATE'
    ) THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF p_status IS NULL OR p_status NOT IN (
        'ACTIVE','INACTIVE','BLOCKED'
    ) THEN
        RETURN jsonb_build_object('status','INVALID_INPUT');
    END IF;

    IF p_actor = p_user THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    UPDATE identity.users u
    SET account_status = p_status,
        updated_at = CURRENT_TIMESTAMP
    WHERE u.user_id = p_user
      AND u.tenant_id = p_tenant
      AND NOT EXISTS (
          SELECT 1
          FROM identity.user_roles ur
          JOIN identity.roles r
            ON r.role_id = ur.role_id
          WHERE ur.user_id = u.user_id
            AND (
                r.role_name IN ('SUPER_ADMIN','SCHOOL_ADMIN')
                OR ur.scope_type = 'GLOBAL'
            )
      );

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status','NOT_FOUND');
    END IF;

    IF p_status <> 'ACTIVE' THEN

        UPDATE identity.sessions
        SET revoked_at = CURRENT_TIMESTAMP
        WHERE user_id = p_user
          AND revoked_at IS NULL;

    END IF;

    RETURN jsonb_build_object(
        'status','UPDATED',
        'userId',p_user,
        'accountStatus',p_status
    );

END;
$$;


--
-- TOC entry 496 (class 1255 OID 22437)
-- Name: admin_create_user(uuid, uuid, text, text, text, text, text); Type: FUNCTION; Schema: identity; Owner: -
--

CREATE FUNCTION identity.admin_create_user(p_actor uuid, p_tenant uuid, p_first_name text, p_last_name text, p_email text, p_password_hash text, p_role text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
DECLARE
    v_user UUID;
    v_role UUID;
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM identity.users u
        JOIN identity.tenants t
          ON t.tenant_id = u.tenant_id
        JOIN identity.user_roles ur
          ON ur.user_id = u.user_id
        JOIN identity.roles r
          ON r.role_id = ur.role_id
        JOIN identity.role_permissions rp
          ON rp.role_id = r.role_id
        JOIN identity.permissions p
          ON p.permission_id = rp.permission_id
        WHERE u.user_id = p_actor
          AND u.tenant_id = p_tenant
          AND u.account_status = 'ACTIVE'
          AND t.status = 'ACTIVE'
          AND r.role_name = 'SCHOOL_ADMIN'
          AND ur.scope_type = 'TENANT'
          AND ur.scope_id = p_tenant
          AND p.permission_code = 'USER_CREATE'
    ) THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF p_role IS NULL OR p_role NOT IN (
        'STUDENT','PARENT','TEACHER'
    ) THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF p_first_name IS NULL
       OR length(trim(p_first_name)) NOT BETWEEN 1 AND 100
       OR length(COALESCE(p_last_name,'')) > 100
       OR p_email IS NULL
       OR length(p_email) NOT BETWEEN 5 AND 254
       OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       OR p_password_hash IS NULL
       OR p_password_hash NOT LIKE '$argon2id$%'
       OR length(p_password_hash) > 512
    THEN
        RETURN jsonb_build_object('status','INVALID_INPUT');
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(lower(trim(p_email)),0)
    );

    IF EXISTS (
        SELECT 1
        FROM identity.users
        WHERE lower(email) = lower(trim(p_email))
    ) THEN
        RETURN jsonb_build_object('status','EMAIL_EXISTS');
    END IF;

    SELECT role_id
    INTO v_role
    FROM identity.roles
    WHERE role_name = p_role;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status','INVALID_ROLE');
    END IF;

    INSERT INTO identity.users (
        tenant_id,
        first_name,
        last_name,
        email,
        password_hash,
        account_status,
        email_verified
    )
    VALUES (
        p_tenant,
        trim(p_first_name),
        NULLIF(trim(p_last_name),''),
        lower(trim(p_email)),
        p_password_hash,
        'ACTIVE',
        FALSE
    )
    RETURNING user_id INTO v_user;

    INSERT INTO identity.user_roles (
        user_id,
        role_id,
        scope_type,
        scope_id
    )
    VALUES (
        v_user,
        v_role,
        'TENANT',
        p_tenant
    );

    RETURN jsonb_build_object(
        'status','CREATED',
        'userId',v_user,
        'role',p_role
    );

EXCEPTION
    WHEN unique_violation THEN
        RETURN jsonb_build_object('status','CONFLICT');
END;
$_$;


--
-- TOC entry 498 (class 1255 OID 22438)
-- Name: can_admin_onboard(uuid, uuid); Type: FUNCTION; Schema: identity; Owner: -
--

CREATE FUNCTION identity.can_admin_onboard(p_actor uuid, p_tenant uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM identity.users u
        JOIN identity.tenants t
          ON t.tenant_id = u.tenant_id
        JOIN identity.user_roles ur
          ON ur.user_id = u.user_id
        JOIN identity.roles r
          ON r.role_id = ur.role_id
        JOIN identity.role_permissions rp
          ON rp.role_id = r.role_id
        JOIN identity.permissions p
          ON p.permission_id = rp.permission_id
        WHERE u.user_id = p_actor
          AND u.tenant_id = p_tenant
          AND u.account_status = 'ACTIVE'
          AND t.status = 'ACTIVE'
          AND r.role_name = 'SCHOOL_ADMIN'
          AND ur.scope_type = 'TENANT'
          AND ur.scope_id = p_tenant
          AND p.permission_code = 'USER_MANAGE'
    );
$$;


--
-- TOC entry 499 (class 1255 OID 22448)
-- Name: can_admin_onboard(uuid, uuid, text); Type: FUNCTION; Schema: identity; Owner: -
--

CREATE FUNCTION identity.can_admin_onboard(p_actor uuid, p_tenant uuid, p_permission text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

    SELECT EXISTS (
        SELECT 1
        FROM identity.users u
        JOIN identity.tenants t
            ON t.tenant_id = u.tenant_id
        JOIN identity.user_roles ur
            ON ur.user_id = u.user_id
        JOIN identity.roles r
            ON r.role_id = ur.role_id
        JOIN identity.role_permissions rp
            ON rp.role_id = r.role_id
        JOIN identity.permissions p
            ON p.permission_id = rp.permission_id
        WHERE u.user_id = p_actor
          AND u.tenant_id = p_tenant
          AND u.account_status = 'ACTIVE'
          AND t.status = 'ACTIVE'
          AND r.role_name = 'SCHOOL_ADMIN'
          AND ur.scope_type = 'TENANT'
          AND ur.scope_id = p_tenant
          AND p.permission_code = p_permission
          AND p_permission IN (
              'STUDENT_MANAGE',
              'TEACHER_MANAGE'
          )
    );

$$;


--
-- TOC entry 495 (class 1255 OID 22439)
-- Name: is_active_tenant_role(uuid, uuid, text); Type: FUNCTION; Schema: identity; Owner: -
--

CREATE FUNCTION identity.is_active_tenant_role(p_user uuid, p_tenant uuid, p_role text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM identity.users u
        JOIN identity.user_roles ur
          ON ur.user_id = u.user_id
        JOIN identity.roles r
          ON r.role_id = ur.role_id
        WHERE u.user_id = p_user
          AND u.tenant_id = p_tenant
          AND u.account_status = 'ACTIVE'
          AND r.role_name = p_role
          AND ur.scope_type = 'TENANT'
          AND ur.scope_id = p_tenant
    );
$$;


--
-- TOC entry 452 (class 1255 OID 22394)
-- Name: record_video_and_refresh_progress(uuid, uuid, uuid, uuid, integer, text); Type: FUNCTION; Schema: learning; Owner: -
--

CREATE FUNCTION learning.record_video_and_refresh_progress(p_student_id uuid, p_tenant_id uuid, p_enrolment_id uuid, p_version_id uuid, p_position integer, p_event text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE
    v_watch JSONB;
    v_progress JSONB;

BEGIN

    v_watch := learning.record_video_progress(
        p_student_id,
        p_tenant_id,
        p_enrolment_id,
        p_version_id,
        p_position,
        p_event
    );

    IF v_watch ->> 'status' <> 'SUCCESS' THEN
        RETURN v_watch;
    END IF;

    v_progress :=
        learning.refresh_video_learning_progress(
            p_student_id,
            p_tenant_id,
            p_enrolment_id,
            p_version_id
        );

    IF v_progress ->> 'status' <> 'SUCCESS' THEN
        RAISE EXCEPTION
            'Learning progress refresh failed';
    END IF;

    RETURN v_watch || jsonb_build_object(
        'learningProgress', v_progress
    );

END;

$$;


--
-- TOC entry 454 (class 1255 OID 22388)
-- Name: record_video_progress(uuid, uuid, uuid, uuid, integer, text); Type: FUNCTION; Schema: learning; Owner: -
--

CREATE FUNCTION learning.record_video_progress(p_student_id uuid, p_tenant_id uuid, p_enrolment_id uuid, p_version_id uuid, p_position integer, p_event text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE
    v_video RECORD;
    v_previous RECORD;

    v_ranges INT4MULTIRANGE;
    v_watched BIGINT := 0;
    v_percentage NUMERIC;
    v_completed BOOLEAN;
    v_elapsed NUMERIC;
    v_now TIMESTAMPTZ;

BEGIN

    IF p_position IS NULL
       OR p_position < 0
       OR p_event IS NULL
       OR p_event NOT IN (
           'START',
           'HEARTBEAT',
           'SEEK',
           'PAUSE'
       )
    THEN
        RETURN jsonb_build_object(
            'status', 'INVALID_INPUT'
        );
    END IF;

    SELECT
        vm.video_id,
        vm.duration_seconds,
        l.lesson_id,
        lc.content_id,
        t.topic_id,
        ch.chapter_id

    INTO v_video

    FROM school.student_enrolments e

    JOIN school.schools sc
        ON sc.school_id = e.school_id

    JOIN identity.users usr
        ON usr.user_id = e.student_id
        AND usr.tenant_id = sc.tenant_id

    JOIN identity.tenants tn
        ON tn.tenant_id = sc.tenant_id

    JOIN academic.sections sec
        ON sec.section_id = e.section_id
        AND sec.school_id = e.school_id
        AND sec.academic_year_id = e.academic_year_id
        AND sec.campus_id IS NOT DISTINCT FROM e.campus_id

    JOIN academic.classes c
        ON c.class_id = sec.class_id

    JOIN academic.class_subjects cs
        ON cs.class_id = c.class_id
        AND cs.board_version_id = c.board_version_id

    JOIN academic.subjects s
        ON s.subject_id = cs.subject_id
        AND s.board_version_id = cs.board_version_id

    JOIN academic.board_versions bv
        ON bv.board_version_id = c.board_version_id

    JOIN academic.boards b
        ON b.board_id = bv.board_id

    JOIN academic.syllabus_versions sv
        ON sv.class_subject_id = cs.class_subject_id

    JOIN academic.units u
        ON u.syllabus_version_id = sv.syllabus_version_id

    JOIN academic.chapters ch
        ON ch.unit_id = u.unit_id
        AND ch.syllabus_version_id = sv.syllabus_version_id

    JOIN progression.student_chapter_access ca
        ON ca.enrolment_id = e.enrolment_id
        AND ca.chapter_id = ch.chapter_id

    JOIN academic.topics t
        ON t.chapter_id = ch.chapter_id

    JOIN learning.lessons l
        ON l.topic_id = t.topic_id

    JOIN learning.lesson_contents lc
        ON lc.lesson_id = l.lesson_id

    JOIN learning.content_versions cv
        ON cv.content_id = lc.content_id

    JOIN learning.content_assets a
        ON a.asset_id = cv.asset_id

    JOIN learning.video_metadata vm
        ON vm.asset_id = a.asset_id

    WHERE e.enrolment_id = p_enrolment_id
      AND e.student_id = p_student_id
      AND sc.tenant_id = p_tenant_id
      AND cv.content_version_id = p_version_id

      AND e.status = 'ACTIVE'
      AND sc.status = 'ACTIVE'
      AND usr.account_status = 'ACTIVE'
      AND tn.status = 'ACTIVE'
      AND sec.status = 'ACTIVE'
      AND c.status = 'ACTIVE'
      AND cs.status = 'ACTIVE'
      AND s.status = 'ACTIVE'
      AND b.status = 'ACTIVE'
      AND bv.status = 'PUBLISHED'
      AND sv.status = 'PUBLISHED'
      AND u.status = 'PUBLISHED'
      AND ch.status = 'PUBLISHED'
      AND t.status = 'PUBLISHED'
      AND l.status = 'PUBLISHED'
      AND cv.status = 'PUBLISHED'

      AND ca.access_status = 'UNLOCKED'
      AND lc.content_type = 'VIDEO'
      AND a.asset_type = 'VIDEO'
      AND a.status = 'ACTIVE'
      AND vm.processing_status = 'COMPLETED'

      AND (
          a.tenant_id IS NULL
          OR a.tenant_id = p_tenant_id
      )

      AND (
          sec.stream_id IS NULL
          OR EXISTS (
              SELECT 1
              FROM academic.stream_subjects ss
              WHERE ss.stream_id = sec.stream_id
                AND ss.class_id = sec.class_id
                AND ss.class_subject_id = cs.class_subject_id
          )
      );

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'status', 'NOT_FOUND'
        );
    END IF;

    IF p_position > v_video.duration_seconds THEN
        RETURN jsonb_build_object(
            'status', 'INVALID_INPUT'
        );
    END IF;

    -- Serialize progress updates for this enrolment.

    PERFORM pg_advisory_xact_lock(
        hashtextextended(p_enrolment_id::text, 0)
    );

    v_now := clock_timestamp();

    INSERT INTO learning.video_watch_coverage (
        enrolment_id,
        video_id,
        last_position,
        last_heartbeat
    )
    VALUES (
        p_enrolment_id,
        v_video.video_id,
        p_position,
        v_now
    )
    ON CONFLICT (enrolment_id, video_id)
    DO NOTHING;

    SELECT *
    INTO v_previous
    FROM learning.video_watch_coverage
    WHERE enrolment_id = p_enrolment_id
      AND video_id = v_video.video_id
    FOR UPDATE;

    v_ranges := v_previous.watched_ranges;

    v_elapsed := EXTRACT(
        EPOCH FROM (
            v_now - v_previous.last_heartbeat
        )
    );

    -- Credit only plausible forward playback.
    -- START and SEEK never add watch credit.

    IF p_event IN ('HEARTBEAT', 'PAUSE')
       AND v_elapsed BETWEEN 0 AND 30
       AND p_position > v_previous.last_position
       AND (
           p_position - v_previous.last_position
       ) <= (v_elapsed + 2.0)
    THEN

        v_ranges := v_ranges + int4multirange(
            int4range(
                v_previous.last_position,
                p_position,
                '[)'
            )
        );

    END IF;

    -- Repeated intervals do not increase coverage.

    SELECT COALESCE(
        SUM(upper(r) - lower(r)), 0
    )
    INTO v_watched
    FROM unnest(v_ranges) AS ranges(r);

    v_watched := LEAST(
        v_watched,
        v_video.duration_seconds
    );

    v_completed :=
        v_watched >= v_video.duration_seconds;

    v_percentage := trunc(
        v_watched * 100.0 /
        v_video.duration_seconds,
        2
    );

    UPDATE learning.video_watch_coverage
    SET watched_ranges = v_ranges,
        last_position = p_position,
        last_heartbeat = v_now

    WHERE enrolment_id = p_enrolment_id
      AND video_id = v_video.video_id;

    INSERT INTO learning.video_watch_history AS h (
        enrolment_id,
        video_id,
        last_position_seconds,
        total_watch_seconds,
        watch_percentage,
        watch_count,
        is_completed,
        first_watched_at,
        last_watched_at,
        completed_at
    )
    VALUES (
        p_enrolment_id,
        v_video.video_id,
        p_position,
        v_watched,
        v_percentage,
        CASE WHEN p_event = 'START' THEN 1 ELSE 0 END,
        v_completed,
        v_now,
        v_now,
        CASE WHEN v_completed THEN v_now ELSE NULL END
    )

    ON CONFLICT (enrolment_id, video_id)

    DO UPDATE SET
        last_position_seconds = EXCLUDED.last_position_seconds,
        total_watch_seconds = EXCLUDED.total_watch_seconds,
        watch_percentage = EXCLUDED.watch_percentage,
        watch_count = h.watch_count + EXCLUDED.watch_count,
        is_completed = EXCLUDED.is_completed,
        last_watched_at = v_now,
        completed_at = CASE
            WHEN v_completed
            THEN COALESCE(h.completed_at, v_now)
            ELSE NULL
        END,
        updated_at = v_now;

    RETURN jsonb_build_object(
        'status', 'SUCCESS',
        'videoId', v_video.video_id,
        'lessonId', v_video.lesson_id,
        'durationSeconds', v_video.duration_seconds,
        'resumePosition', p_position,
        'watchedSeconds', v_watched,
        'watchPercentage', v_percentage,
        'isCompleted', v_completed
    );

END;

$$;


--
-- TOC entry 451 (class 1255 OID 22392)
-- Name: refresh_video_learning_progress(uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: learning; Owner: -
--

CREATE FUNCTION learning.refresh_video_learning_progress(p_student_id uuid, p_tenant_id uuid, p_enrolment_id uuid, p_version_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE
    v_target RECORD;
    v_lesson_percentage NUMERIC;
    v_topic_percentage NUMERIC;
    v_chapter_percentage NUMERIC;
    v_now TIMESTAMPTZ;

BEGIN

    -- Validate student ownership and curriculum eligibility.

    SELECT
        l.lesson_id,
        t.topic_id,
        ch.chapter_id

    INTO v_target

    FROM school.student_enrolments e

    JOIN school.schools sc
        ON sc.school_id = e.school_id

    JOIN identity.users usr
        ON usr.user_id = e.student_id
        AND usr.tenant_id = sc.tenant_id

    JOIN identity.tenants tn
        ON tn.tenant_id = sc.tenant_id

    JOIN academic.sections sec
        ON sec.section_id = e.section_id
        AND sec.school_id = e.school_id
        AND sec.academic_year_id = e.academic_year_id
        AND sec.campus_id IS NOT DISTINCT FROM e.campus_id

    JOIN academic.classes c
        ON c.class_id = sec.class_id

    JOIN academic.class_subjects cs
        ON cs.class_id = c.class_id
        AND cs.board_version_id = c.board_version_id

    JOIN academic.subjects s
        ON s.subject_id = cs.subject_id
        AND s.board_version_id = cs.board_version_id

    JOIN academic.board_versions bv
        ON bv.board_version_id = c.board_version_id

    JOIN academic.boards b
        ON b.board_id = bv.board_id

    JOIN academic.syllabus_versions sv
        ON sv.class_subject_id = cs.class_subject_id

    JOIN academic.units u
        ON u.syllabus_version_id = sv.syllabus_version_id

    JOIN academic.chapters ch
        ON ch.unit_id = u.unit_id
        AND ch.syllabus_version_id = sv.syllabus_version_id

    JOIN progression.student_chapter_access ca
        ON ca.enrolment_id = e.enrolment_id
        AND ca.chapter_id = ch.chapter_id

    JOIN academic.topics t
        ON t.chapter_id = ch.chapter_id

    JOIN learning.lessons l
        ON l.topic_id = t.topic_id

    JOIN learning.lesson_contents lc
        ON lc.lesson_id = l.lesson_id

    JOIN learning.content_versions cv
        ON cv.content_id = lc.content_id

    JOIN learning.content_assets a
        ON a.asset_id = cv.asset_id

    JOIN learning.video_metadata vm
        ON vm.asset_id = a.asset_id

    WHERE e.enrolment_id = p_enrolment_id
      AND e.student_id = p_student_id
      AND sc.tenant_id = p_tenant_id
      AND cv.content_version_id = p_version_id

      AND e.status = 'ACTIVE'
      AND sc.status = 'ACTIVE'
      AND usr.account_status = 'ACTIVE'
      AND tn.status = 'ACTIVE'
      AND sec.status = 'ACTIVE'
      AND c.status = 'ACTIVE'
      AND cs.status = 'ACTIVE'
      AND s.status = 'ACTIVE'
      AND b.status = 'ACTIVE'
      AND bv.status = 'PUBLISHED'
      AND sv.status = 'PUBLISHED'
      AND u.status = 'PUBLISHED'
      AND ch.status = 'PUBLISHED'
      AND t.status = 'PUBLISHED'
      AND l.status = 'PUBLISHED'
      AND cv.status = 'PUBLISHED'

      AND ca.access_status = 'UNLOCKED'
      AND lc.content_type = 'VIDEO'
      AND a.asset_type = 'VIDEO'
      AND a.status = 'ACTIVE'
      AND vm.processing_status = 'COMPLETED'

      AND (
          a.tenant_id IS NULL
          OR a.tenant_id = p_tenant_id
      )

      AND (
          sec.stream_id IS NULL
          OR EXISTS (
              SELECT 1
              FROM academic.stream_subjects ss
              WHERE ss.stream_id = sec.stream_id
                AND ss.class_id = sec.class_id
                AND ss.class_subject_id = cs.class_subject_id
          )
      );

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'status', 'NOT_FOUND'
        );
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(p_enrolment_id::text, 0)
    );

    v_now := clock_timestamp();


    -- =========================================
    -- 1. CALCULATE LESSON COMPLETION
    -- =========================================

    SELECT COALESCE(
        trunc(
            AVG(
                CASE

                    WHEN lc.content_type = 'VIDEO'
                     AND cv.status = 'PUBLISHED'
                     AND a.status = 'ACTIVE'
                     AND a.asset_type = 'VIDEO'
                     AND vm.processing_status = 'COMPLETED'
                     AND (
                         a.tenant_id IS NULL
                         OR a.tenant_id = p_tenant_id
                     )
                    THEN
                        CASE
                            WHEN wh.is_completed = TRUE
                             AND wh.watch_percentage = 100
                            THEN 100
                            ELSE LEAST(
                                COALESCE(
                                    wh.watch_percentage, 0
                                ),
                                99.99
                            )
                        END

                    ELSE 0

                END
            ),
            2
        ),
        0
    )

    INTO v_lesson_percentage

    FROM learning.lesson_contents lc

    LEFT JOIN learning.content_versions cv
        ON cv.content_id = lc.content_id
        AND cv.status = 'PUBLISHED'

    LEFT JOIN learning.content_assets a
        ON a.asset_id = cv.asset_id

    LEFT JOIN learning.video_metadata vm
        ON vm.asset_id = a.asset_id

    LEFT JOIN learning.video_watch_history wh
        ON wh.video_id = vm.video_id
        AND wh.enrolment_id = p_enrolment_id

    WHERE lc.lesson_id = v_target.lesson_id
      AND lc.is_mandatory = TRUE;


    INSERT INTO learning.student_lesson_progress AS lp (
        enrolment_id,
        lesson_id,
        completion_percentage,
        progress_status,
        started_at,
        completed_at,
        last_accessed_at
    )
    VALUES (
        p_enrolment_id,
        v_target.lesson_id,
        v_lesson_percentage,

        CASE
            WHEN v_lesson_percentage = 100
            THEN 'COMPLETED'
            ELSE 'IN_PROGRESS'
        END,

        v_now,

        CASE
            WHEN v_lesson_percentage = 100
            THEN v_now
            ELSE NULL
        END,

        v_now
    )

    ON CONFLICT (enrolment_id, lesson_id)

    DO UPDATE SET
        completion_percentage =
            EXCLUDED.completion_percentage,

        progress_status =
            EXCLUDED.progress_status,

        started_at =
            COALESCE(lp.started_at, v_now),

        completed_at = CASE
            WHEN v_lesson_percentage = 100
            THEN COALESCE(lp.completed_at, v_now)
            ELSE NULL
        END,

        last_accessed_at = v_now,
        updated_at = v_now;


    -- =========================================
    -- 2. CALCULATE TOPIC COMPLETION
    -- =========================================

    SELECT COALESCE(
        trunc(
            AVG(
                COALESCE(lp.completion_percentage, 0)
            ),
            2
        ),
        0
    )

    INTO v_topic_percentage

    FROM learning.lessons l

    LEFT JOIN learning.student_lesson_progress lp
        ON lp.lesson_id = l.lesson_id
        AND lp.enrolment_id = p_enrolment_id

    WHERE l.topic_id = v_target.topic_id
      AND l.status = 'PUBLISHED'
      AND l.is_mandatory = TRUE;


    INSERT INTO learning.student_topic_progress AS tp (
        enrolment_id,
        topic_id,
        completion_percentage,
        progress_status,
        started_at,
        completed_at
    )
    VALUES (
        p_enrolment_id,
        v_target.topic_id,
        v_topic_percentage,

        CASE
            WHEN v_topic_percentage = 100
            THEN 'COMPLETED'
            ELSE 'IN_PROGRESS'
        END,

        v_now,

        CASE
            WHEN v_topic_percentage = 100
            THEN v_now
            ELSE NULL
        END
    )

    ON CONFLICT (enrolment_id, topic_id)

    DO UPDATE SET
        completion_percentage =
            EXCLUDED.completion_percentage,

        progress_status =
            EXCLUDED.progress_status,

        started_at =
            COALESCE(tp.started_at, v_now),

        completed_at = CASE
            WHEN v_topic_percentage = 100
            THEN COALESCE(tp.completed_at, v_now)
            ELSE NULL
        END,

        updated_at = v_now;


    -- =========================================
    -- 3. CALCULATE CHAPTER LEARNING COMPLETION
    -- =========================================

    SELECT COALESCE(
        trunc(
            AVG(
                COALESCE(tp.completion_percentage, 0)
            ),
            2
        ),
        0
    )

    INTO v_chapter_percentage

    FROM academic.topics t

    LEFT JOIN learning.student_topic_progress tp
        ON tp.topic_id = t.topic_id
        AND tp.enrolment_id = p_enrolment_id

    WHERE t.chapter_id = v_target.chapter_id
      AND t.status = 'PUBLISHED';


    INSERT INTO learning.student_chapter_progress AS cp (
        enrolment_id,
        chapter_id,
        completion_percentage,
        progress_status,
        started_at,
        completed_at
    )
    VALUES (
        p_enrolment_id,
        v_target.chapter_id,
        v_chapter_percentage,

        CASE
            WHEN v_chapter_percentage = 100
            THEN 'COMPLETED'
            ELSE 'IN_PROGRESS'
        END,

        v_now,

        CASE
            WHEN v_chapter_percentage = 100
            THEN v_now
            ELSE NULL
        END
    )

    ON CONFLICT (enrolment_id, chapter_id)

    DO UPDATE SET
        completion_percentage =
            EXCLUDED.completion_percentage,

        progress_status =
            EXCLUDED.progress_status,

        started_at =
            COALESCE(cp.started_at, v_now),

        completed_at = CASE
            WHEN v_chapter_percentage = 100
            THEN COALESCE(cp.completed_at, v_now)
            ELSE NULL
        END,

        updated_at = v_now;


    -- IMPORTANT:
    -- No chapter access or unlock status is modified.

    RETURN jsonb_build_object(
        'status', 'SUCCESS',

        'lessonId', v_target.lesson_id,
        'lessonPercentage', v_lesson_percentage,
        'lessonCompleted', v_lesson_percentage = 100,

        'topicId', v_target.topic_id,
        'topicPercentage', v_topic_percentage,
        'topicCompleted', v_topic_percentage = 100,

        'chapterId', v_target.chapter_id,
        'chapterPercentage', v_chapter_percentage,
        'chapterLearningCompleted',
            v_chapter_percentage = 100
    );

END;

$$;


--
-- TOC entry 488 (class 1255 OID 22422)
-- Name: student_revision_topics(uuid, uuid); Type: FUNCTION; Schema: learning; Owner: -
--

CREATE FUNCTION learning.student_revision_topics(p_student uuid, p_tenant uuid) RETURNS TABLE(enrolment_id uuid, topic_id uuid, chapter_id uuid, unit_id uuid, syllabus_version_id uuid, class_subject_id uuid, school_id uuid, topic_completed boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT DISTINCT
        e.enrolment_id,
        t.topic_id,
        ch.chapter_id,
        un.unit_id,
        sv.syllabus_version_id,
        cs.class_subject_id,
        e.school_id,
        COALESCE(tp.progress_status = 'COMPLETED', FALSE)

    FROM school.student_enrolments e

    JOIN identity.users usr
      ON usr.user_id = e.student_id
     AND usr.tenant_id = p_tenant

    JOIN identity.tenants tn
      ON tn.tenant_id = usr.tenant_id

    JOIN school.schools sc
      ON sc.school_id = e.school_id

    JOIN academic.sections sec
      ON sec.section_id = e.section_id
     AND sec.school_id = e.school_id
     AND sec.academic_year_id = e.academic_year_id
     AND sec.campus_id IS NOT DISTINCT FROM e.campus_id

    JOIN academic.classes c
      ON c.class_id = sec.class_id

    JOIN academic.class_subjects cs
      ON cs.class_id = c.class_id
     AND cs.board_version_id = c.board_version_id

    JOIN academic.subjects sub
      ON sub.subject_id = cs.subject_id
     AND sub.board_version_id = c.board_version_id

    JOIN academic.board_versions bv
      ON bv.board_version_id = c.board_version_id

    JOIN academic.boards b
      ON b.board_id = bv.board_id

    JOIN academic.syllabus_versions sv
      ON sv.class_subject_id = cs.class_subject_id

    JOIN academic.units un
      ON un.syllabus_version_id = sv.syllabus_version_id

    JOIN academic.chapters ch
      ON ch.unit_id = un.unit_id
     AND ch.syllabus_version_id = sv.syllabus_version_id

    JOIN academic.topics t
      ON t.chapter_id = ch.chapter_id

    JOIN progression.student_chapter_access ca
      ON ca.enrolment_id = e.enrolment_id
     AND ca.chapter_id = ch.chapter_id

    LEFT JOIN learning.student_topic_progress tp
      ON tp.enrolment_id = e.enrolment_id
     AND tp.topic_id = t.topic_id

    WHERE e.student_id = p_student
      AND sc.tenant_id = p_tenant
      AND usr.account_status = 'ACTIVE'
      AND tn.status = 'ACTIVE'
      AND e.status = 'ACTIVE'
      AND sc.status = 'ACTIVE'
      AND sec.status = 'ACTIVE'
      AND c.status = 'ACTIVE'
      AND cs.status = 'ACTIVE'
      AND sub.status = 'ACTIVE'
      AND b.status = 'ACTIVE'
      AND bv.status = 'PUBLISHED'
      AND sv.status = 'PUBLISHED'
      AND un.status = 'PUBLISHED'
      AND ch.status = 'PUBLISHED'
      AND t.status = 'PUBLISHED'
      AND ca.access_status = 'UNLOCKED'
      AND (
          sec.stream_id IS NULL
          OR EXISTS (
              SELECT 1
              FROM academic.stream_subjects ss
              WHERE ss.stream_id = sec.stream_id
                AND ss.class_id = c.class_id
                AND ss.class_subject_id = cs.class_subject_id
                AND ss.status = 'ACTIVE'
          )
      );
$$;


--
-- TOC entry 459 (class 1255 OID 22291)
-- Name: validate_revision_summary_scope(); Type: FUNCTION; Schema: learning; Owner: -
--

CREATE FUNCTION learning.validate_revision_summary_scope() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN

    IF NEW.summary_scope = 'UNIT'
    AND NOT EXISTS
    (
        SELECT 1
        FROM academic.units u
        WHERE u.unit_id = NEW.unit_id
        AND u.syllabus_version_id =
            NEW.syllabus_version_id
    )
    THEN
        RAISE EXCEPTION
            'Unit does not belong to the selected syllabus';
    END IF;


    IF NEW.summary_scope = 'CHAPTER'
    AND NOT EXISTS
    (
        SELECT 1
        FROM academic.chapters c
        WHERE c.chapter_id = NEW.chapter_id
        AND c.syllabus_version_id =
            NEW.syllabus_version_id
    )
    THEN
        RAISE EXCEPTION
            'Chapter does not belong to the selected syllabus';
    END IF;


    IF NEW.summary_scope = 'TOPIC'
    AND NOT EXISTS
    (
        SELECT 1
        FROM academic.topics t

        JOIN academic.chapters c
            ON c.chapter_id = t.chapter_id

        WHERE t.topic_id = NEW.topic_id
        AND c.syllabus_version_id =
            NEW.syllabus_version_id
    )
    THEN
        RAISE EXCEPTION
            'Topic does not belong to the selected syllabus';
    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 443 (class 1255 OID 18810)
-- Name: apply_faculty_override(uuid, uuid); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.apply_faculty_override(p_override_id uuid, p_approver_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_override RECORD;
    v_access_id UUID;
    v_school_id UUID;
    v_syllabus_id UUID;
BEGIN

    SELECT *
    INTO v_override
    FROM progression.faculty_overrides
    WHERE override_id = p_override_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Override request not found';
    END IF;

    IF v_override.override_status <> 'PENDING' THEN
        RAISE EXCEPTION 'Override request is not pending';
    END IF;

    SELECT school_id
    INTO v_school_id
    FROM school.student_enrolments
    WHERE enrolment_id = v_override.enrolment_id
      AND status = 'ACTIVE'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Inactive or invalid enrolment';
    END IF;

    -- Require explicitly assigned school-scoped permission

    IF NOT EXISTS (
        SELECT 1
        FROM identity.user_roles ur
        JOIN identity.role_permissions rp
          ON rp.role_id = ur.role_id
        JOIN identity.permissions p
          ON p.permission_id = rp.permission_id
        WHERE ur.user_id = p_approver_id
          AND ur.scope_type = 'SCHOOL'
          AND ur.scope_id = v_school_id
          AND p.permission_code = 'PROGRESSION_OVERRIDE'
    ) THEN
        RAISE EXCEPTION 'Unauthorized faculty override';
    END IF;

    SELECT syllabus_version_id
    INTO v_syllabus_id
    FROM academic.chapters
    WHERE chapter_id = v_override.chapter_id
      AND status = 'PUBLISHED';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid target chapter';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM progression.progression_policies
        WHERE syllabus_version_id = v_syllabus_id
          AND is_active = TRUE
          AND allow_faculty_override = TRUE
    ) THEN
        RAISE EXCEPTION 'Faculty override is disabled';
    END IF;

    PERFORM progression.initialize_student_chapter_access(
        v_override.enrolment_id,
        v_syllabus_id
    );

    UPDATE progression.student_chapter_access
    SET access_status = 'UNLOCKED',
        unlock_method = 'FACULTY_OVERRIDE',
        unlocked_at = CURRENT_TIMESTAMP,
        unlocked_by = p_approver_id,
        unlock_reason = v_override.override_reason,
        updated_at = CURRENT_TIMESTAMP
    WHERE enrolment_id = v_override.enrolment_id
      AND chapter_id = v_override.chapter_id
      AND access_status = 'LOCKED'
    RETURNING chapter_access_id
    INTO v_access_id;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    UPDATE progression.faculty_overrides
    SET override_status = 'APPLIED',
        approved_by = p_approver_id,
        decided_at = CURRENT_TIMESTAMP,
        applied_at = CURRENT_TIMESTAMP
    WHERE override_id = p_override_id;

    INSERT INTO progression.chapter_unlock_history (
        chapter_access_id,
        override_id,
        previous_status,
        new_status,
        change_source,
        change_reason,
        changed_by
    )
    VALUES (
        v_access_id,
        p_override_id,
        'LOCKED',
        'UNLOCKED',
        'FACULTY_OVERRIDE',
        v_override.override_reason,
        p_approver_id
    );

    RETURN TRUE;

END;
$$;


--
-- TOC entry 470 (class 1255 OID 22354)
-- Name: authorized_chapter_override(uuid, uuid, uuid, uuid, text); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.authorized_chapter_override(p_actor_id uuid, p_tenant_id uuid, p_enrolment_id uuid, p_chapter_id uuid, p_reason text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE
    v_school_id UUID;
    v_override_id UUID;
    v_applied BOOLEAN;

BEGIN

    IF p_reason IS NULL
       OR length(btrim(p_reason)) < 10
       OR length(p_reason) > 2000
    THEN
        RETURN jsonb_build_object(
            'status', 'INVALID_REASON'
        );
    END IF;

    SELECT e.school_id
    INTO v_school_id
    FROM school.student_enrolments e

    JOIN school.schools sc
        ON sc.school_id = e.school_id

    JOIN identity.tenants tn
        ON tn.tenant_id = sc.tenant_id

    WHERE e.enrolment_id = p_enrolment_id
      AND sc.tenant_id = p_tenant_id
      AND e.status = 'ACTIVE'
      AND sc.status = 'ACTIVE'
      AND tn.status = 'ACTIVE'

    FOR UPDATE OF e;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'status', 'NOT_FOUND'
        );
    END IF;

    -- Verify active faculty and school-scoped permission.

    IF NOT EXISTS (

        SELECT 1
        FROM identity.users usr

        JOIN identity.user_roles ur
            ON ur.user_id = usr.user_id

        JOIN identity.roles r
            ON r.role_id = ur.role_id

        JOIN identity.role_permissions rp
            ON rp.role_id = r.role_id

        JOIN identity.permissions p
            ON p.permission_id = rp.permission_id

        WHERE usr.user_id = p_actor_id
          AND usr.tenant_id = p_tenant_id
          AND usr.account_status = 'ACTIVE'
          AND r.role_name = 'ACADEMIC_COORDINATOR'
          AND ur.scope_type = 'SCHOOL'
          AND ur.scope_id = v_school_id
          AND p.permission_code = 'PROGRESSION_OVERRIDE'

    ) THEN

        RETURN jsonb_build_object(
            'status', 'FORBIDDEN'
        );

    END IF;

    -- Verify existing chapter access.

    IF NOT EXISTS (

        SELECT 1
        FROM progression.student_chapter_access ca

        JOIN academic.chapters ch
            ON ch.chapter_id = ca.chapter_id

        WHERE ca.enrolment_id = p_enrolment_id
          AND ca.chapter_id = p_chapter_id
          AND ch.status = 'PUBLISHED'

    ) THEN

        RETURN jsonb_build_object(
            'status', 'NOT_FOUND'
        );

    END IF;

    IF EXISTS (

        SELECT 1
        FROM progression.student_chapter_access
        WHERE enrolment_id = p_enrolment_id
          AND chapter_id = p_chapter_id
          AND access_status = 'UNLOCKED'

    ) THEN

        RETURN jsonb_build_object(
            'status', 'ALREADY_UNLOCKED'
        );

    END IF;

    -- Respect existing progression policy.

    IF NOT EXISTS (

        SELECT 1
        FROM academic.chapters ch

        JOIN progression.progression_policies pp
            ON pp.syllabus_version_id =
                ch.syllabus_version_id

        WHERE ch.chapter_id = p_chapter_id
          AND pp.is_active = TRUE
          AND pp.allow_faculty_override = TRUE

    ) THEN

        RETURN jsonb_build_object(
            'status', 'OVERRIDE_DISABLED'
        );

    END IF;

    INSERT INTO progression.faculty_overrides (
        enrolment_id,
        chapter_id,
        requested_by,
        override_reason,
        override_status
    )
    VALUES (
        p_enrolment_id,
        p_chapter_id,
        p_actor_id,
        btrim(p_reason),
        'PENDING'
    )
    RETURNING override_id
    INTO v_override_id;

    v_applied := progression.apply_faculty_override(
        v_override_id,
        p_actor_id
    );

    IF v_applied IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Override could not be applied';
    END IF;

    RETURN jsonb_build_object(
        'status', 'APPLIED',
        'overrideId', v_override_id,
        'enrolmentId', p_enrolment_id,
        'chapterId', p_chapter_id,
        'accessStatus', 'UNLOCKED'
    );

END;

$$;


--
-- TOC entry 419 (class 1255 OID 18784)
-- Name: auto_create_policy(); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.auto_create_policy() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN

    PERFORM progression.create_default_policy(
        NEW.syllabus_version_id
    );

    RETURN NEW;

END;
$$;


--
-- TOC entry 441 (class 1255 OID 18808)
-- Name: auto_process_assessment_result(); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.auto_process_assessment_result() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.result_status IN (
        'FINALIZED', 'PUBLISHED'
    ) THEN
        PERFORM progression.process_assessment_result(
            NEW.result_id
        );
    END IF;

    RETURN NEW;
END;
$$;


--
-- TOC entry 440 (class 1255 OID 18805)
-- Name: check_chapter_prerequisites(uuid, uuid); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.check_chapter_prerequisites(p_enrolment_id uuid, p_chapter_id uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM school.student_enrolments
        WHERE enrolment_id = p_enrolment_id
          AND status = 'ACTIVE'
    ) THEN
        RETURN FALSE;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM academic.chapters
        WHERE chapter_id = p_chapter_id
          AND status = 'PUBLISHED'
    ) THEN
        RETURN FALSE;
    END IF;

    RETURN NOT EXISTS (
        SELECT 1
        FROM progression.chapter_prerequisites cp
        WHERE cp.chapter_id = p_chapter_id
          AND cp.is_mandatory = TRUE
          AND NOT EXISTS (
              SELECT 1
              FROM progression.progression_evaluations pe
              JOIN assessment.assessment_results ar
                ON ar.result_id = pe.result_id
              WHERE pe.enrolment_id = p_enrolment_id
                AND pe.chapter_id =
                    cp.prerequisite_chapter_id
                AND pe.evaluation_outcome = 'PASSED'
                AND ar.result_status IN (
                    'FINALIZED', 'PUBLISHED'
                )
                AND ar.obtained_marks = pe.obtained_marks
                AND ar.total_marks = pe.total_marks
          )
    );
END;
$$;


--
-- TOC entry 418 (class 1255 OID 18783)
-- Name: create_default_policy(uuid); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.create_default_policy(p_syllabus_version_id uuid) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_policy_id UUID;
BEGIN

    INSERT INTO progression.progression_policies (
        syllabus_version_id,
        policy_name,
        threshold_percentage,
        comparison_operator,
        require_finalized_result,
        allow_reassessment,
        allow_faculty_override,
        recommend_revision,
        is_active
    )
    VALUES (
        p_syllabus_version_id,
        'Default Chapter Progression Policy',
        70,
        'GT',
        TRUE,
        TRUE,
        TRUE,
        TRUE,
        TRUE
    )
    ON CONFLICT (syllabus_version_id)
    WHERE is_active = TRUE
    DO NOTHING
    RETURNING policy_id INTO v_policy_id;

    IF v_policy_id IS NULL THEN

        SELECT policy_id
        INTO v_policy_id
        FROM progression.progression_policies
        WHERE syllabus_version_id = p_syllabus_version_id
        AND is_active = TRUE;

    END IF;

    RETURN v_policy_id;

END;
$$;


--
-- TOC entry 425 (class 1255 OID 18803)
-- Name: evaluate_score(numeric, numeric, numeric); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.evaluate_score(p_obtained_marks numeric, p_total_marks numeric, p_threshold_percentage numeric DEFAULT 70) RETURNS character varying
    LANGUAGE plpgsql IMMUTABLE
    AS $$
BEGIN
    IF p_obtained_marks IS NULL
       OR p_total_marks IS NULL
       OR p_threshold_percentage IS NULL
       OR p_total_marks <= 0
       OR p_obtained_marks < 0
       OR p_obtained_marks > p_total_marks
       OR p_threshold_percentage NOT BETWEEN 0 AND 100
    THEN
        RAISE EXCEPTION 'Invalid marks or threshold';
    END IF;

    IF p_obtained_marks * 100 >
       p_total_marks * p_threshold_percentage THEN
        RETURN 'PASSED';

    ELSIF p_obtained_marks * 100 =
          p_total_marks * p_threshold_percentage THEN
        RETURN 'THRESHOLD_NOT_EXCEEDED';

    ELSE
        RETURN 'FAILED';
    END IF;
END;
$$;


--
-- TOC entry 422 (class 1255 OID 18786)
-- Name: generate_chapter_prerequisites(uuid); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.generate_chapter_prerequisites(p_syllabus_version_id uuid) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_inserted_count INTEGER;
BEGIN

    PERFORM 1
    FROM academic.syllabus_versions
    WHERE syllabus_version_id = p_syllabus_version_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid syllabus version ID';
    END IF;

    INSERT INTO progression.chapter_prerequisites (
        syllabus_version_id,
        chapter_id,
        prerequisite_chapter_id,
        is_mandatory
    )
    SELECT
        syllabus_version_id,
        chapter_id,
        previous_chapter_id,
        TRUE
    FROM (
        SELECT
            syllabus_version_id,
            chapter_id,
            LAG(chapter_id) OVER (
                ORDER BY chapter_number
            ) AS previous_chapter_id
        FROM academic.chapters
        WHERE syllabus_version_id = p_syllabus_version_id
        AND status = 'PUBLISHED'
    ) AS chapter_sequence
    WHERE previous_chapter_id IS NOT NULL

    ON CONFLICT (chapter_id, prerequisite_chapter_id)
    DO NOTHING;

    GET DIAGNOSTICS v_inserted_count = ROW_COUNT;

    RETURN v_inserted_count;

END;
$$;


--
-- TOC entry 426 (class 1255 OID 18804)
-- Name: get_next_chapter(uuid); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.get_next_chapter(p_chapter_id uuid) RETURNS uuid
    LANGUAGE sql STABLE
    AS $$
    SELECT next_chapter.chapter_id
    FROM academic.chapters current_chapter
    JOIN academic.chapters next_chapter
      ON next_chapter.syllabus_version_id =
         current_chapter.syllabus_version_id
    WHERE current_chapter.chapter_id = p_chapter_id
      AND current_chapter.status = 'PUBLISHED'
      AND next_chapter.status = 'PUBLISHED'
      AND next_chapter.chapter_number >
          current_chapter.chapter_number
    ORDER BY next_chapter.chapter_number
    LIMIT 1;
$$;


--
-- TOC entry 438 (class 1255 OID 18797)
-- Name: initialize_student_chapter_access(uuid, uuid); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.initialize_student_chapter_access(p_enrolment_id uuid, p_syllabus_version_id uuid) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_first_chapter_id UUID;
    v_inserted_count INTEGER;
BEGIN

    -- Validate student curriculum eligibility

    IF NOT EXISTS (
        SELECT 1
        FROM school.student_enrolments se

        JOIN academic.sections sec
            ON sec.section_id = se.section_id
            AND sec.school_id = se.school_id
            AND sec.academic_year_id = se.academic_year_id

        JOIN academic.class_subjects cs
            ON cs.class_id = sec.class_id

        JOIN academic.syllabus_versions sv
            ON sv.class_subject_id = cs.class_subject_id

        WHERE se.enrolment_id = p_enrolment_id
        AND se.status = 'ACTIVE'
        AND sv.syllabus_version_id = p_syllabus_version_id
        AND sv.status = 'PUBLISHED'

        AND se.campus_id IS NOT DISTINCT FROM sec.campus_id

        AND (
            sec.stream_id IS NULL
            OR EXISTS (
                SELECT 1
                FROM academic.stream_subjects ss
                WHERE ss.stream_id = sec.stream_id
                AND ss.class_subject_id = cs.class_subject_id
                AND ss.class_id = sec.class_id
            )
        )
    ) THEN

        RAISE EXCEPTION
            'Student enrolment is not eligible for this published syllabus';

    END IF;

    -- Identify the first published chapter

    SELECT chapter_id
    INTO v_first_chapter_id
    FROM academic.chapters
    WHERE syllabus_version_id = p_syllabus_version_id
    AND status = 'PUBLISHED'
    ORDER BY chapter_number
    LIMIT 1;

    IF v_first_chapter_id IS NULL THEN
        RETURN 0;
    END IF;

    -- Initialize student chapter access

    WITH inserted_access AS (

        INSERT INTO progression.student_chapter_access (
            enrolment_id,
            chapter_id,
            access_status,
            unlock_method,
            unlocked_at,
            unlock_reason
        )
        SELECT
            p_enrolment_id,
            chapter_id,

            CASE
                WHEN chapter_id = v_first_chapter_id
                    THEN 'UNLOCKED'
                ELSE 'LOCKED'
            END,

            CASE
                WHEN chapter_id = v_first_chapter_id
                    THEN 'INITIAL_ACCESS'
                ELSE NULL
            END,

            CASE
                WHEN chapter_id = v_first_chapter_id
                    THEN CURRENT_TIMESTAMP
                ELSE NULL
            END,

            CASE
                WHEN chapter_id = v_first_chapter_id
                    THEN 'Initial chapter access'
                ELSE NULL
            END

        FROM academic.chapters
        WHERE syllabus_version_id = p_syllabus_version_id
        AND status = 'PUBLISHED'

        ON CONFLICT (enrolment_id, chapter_id)
        DO NOTHING

        RETURNING chapter_access_id, access_status

    ),

    inserted_history AS (

        INSERT INTO progression.chapter_unlock_history (
            chapter_access_id,
            previous_status,
            new_status,
            change_source,
            change_reason
        )
        SELECT
            chapter_access_id,
            NULL,
            'UNLOCKED',
            'INITIAL_ACCESS',
            'First published chapter unlocked'
        FROM inserted_access
        WHERE access_status = 'UNLOCKED'

        RETURNING history_id

    )

    SELECT COUNT(*)::INTEGER
    INTO v_inserted_count
    FROM inserted_access;

    RETURN v_inserted_count;

END;
$$;


--
-- TOC entry 448 (class 1255 OID 20522)
-- Name: notify_chapter_unlock(); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.notify_chapter_unlock() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_student_id UUID;
    v_chapter_title VARCHAR;
BEGIN

    IF NEW.access_status = 'UNLOCKED'
       AND OLD.access_status = 'LOCKED' THEN

        SELECT student_id
        INTO v_student_id
        FROM school.student_enrolments
        WHERE enrolment_id = NEW.enrolment_id;

        SELECT chapter_title
        INTO v_chapter_title
        FROM academic.chapters
        WHERE chapter_id = NEW.chapter_id;

        PERFORM communication.create_notification(
            v_student_id,
            'CHAPTER_UNLOCKED',
            'New Chapter Unlocked',
            'You can now access ' || v_chapter_title
        );

    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 444 (class 1255 OID 18806)
-- Name: process_assessment_result(uuid); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.process_assessment_result(p_result_id uuid) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_result RECORD;
    v_policy RECORD;
    v_next_chapter UUID;
    v_outcome VARCHAR;
    v_action VARCHAR;
    v_evaluation_id UUID;
    v_access_id UUID;
    v_evaluation_number INTEGER;
BEGIN

    SELECT
        ar.result_id,
        ar.obtained_marks,
        ar.total_marks,
        ar.result_status,
        aa.enrolment_id,
        aa.attempt_status,
        a.chapter_id,
        a.syllabus_version_id,
        a.school_id,
        a.is_progression_assessment,
        a.total_marks AS assessment_total_marks

    INTO v_result

    FROM assessment.assessment_results ar

    JOIN assessment.assessment_attempts aa
      ON aa.attempt_id = ar.attempt_id

    JOIN assessment.assessments a
      ON a.assessment_id = aa.assessment_id

    WHERE ar.result_id = p_result_id;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF v_result.result_status NOT IN (
        'FINALIZED', 'PUBLISHED'
    ) THEN
        RETURN NULL;
    END IF;

    IF v_result.attempt_status <> 'EVALUATED'
       OR v_result.is_progression_assessment
          IS DISTINCT FROM TRUE
       OR v_result.chapter_id IS NULL THEN
        RETURN NULL;
    END IF;

    IF v_result.total_marks <>
       v_result.assessment_total_marks THEN
        RAISE EXCEPTION 'Assessment total marks mismatch';
    END IF;

    -- Serialize progression processing for this enrolment

    PERFORM 1
    FROM school.student_enrolments se
    WHERE se.enrolment_id = v_result.enrolment_id
      AND se.status = 'ACTIVE'
      AND (
          v_result.school_id IS NULL
          OR se.school_id = v_result.school_id
      )
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    -- Validate and initialize curriculum access

    PERFORM progression.initialize_student_chapter_access(
        v_result.enrolment_id,
        v_result.syllabus_version_id
    );

    IF NOT EXISTS (
        SELECT 1
        FROM progression.student_chapter_access
        WHERE enrolment_id = v_result.enrolment_id
          AND chapter_id = v_result.chapter_id
          AND access_status = 'UNLOCKED'
    ) THEN
        RETURN NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM academic.chapters
        WHERE chapter_id = v_result.chapter_id
          AND syllabus_version_id =
              v_result.syllabus_version_id
          AND status = 'PUBLISHED'
    ) THEN
        RETURN NULL;
    END IF;

    -- Prevent duplicate evaluation of unchanged results

    SELECT progression_evaluation_id
    INTO v_evaluation_id
    FROM progression.progression_evaluations
    WHERE result_id = p_result_id
      AND obtained_marks = v_result.obtained_marks
      AND total_marks = v_result.total_marks
      AND evaluation_number = (
          SELECT MAX(evaluation_number)
          FROM progression.progression_evaluations
          WHERE result_id = p_result_id
      );

    IF FOUND THEN
        RETURN v_evaluation_id;
    END IF;

    PERFORM progression.create_default_policy(
        v_result.syllabus_version_id
    );

    SELECT *
    INTO v_policy
    FROM progression.progression_policies
    WHERE syllabus_version_id =
          v_result.syllabus_version_id
      AND is_active = TRUE;

    -- Enforce the established strict 70% requirement

    IF v_policy.threshold_percentage <> 70
       OR v_policy.comparison_operator <> 'GT' THEN
        RAISE EXCEPTION
            'Progression policy must use strict greater than 70 percent';
    END IF;

    PERFORM progression.generate_chapter_prerequisites(
        v_result.syllabus_version_id
    );

    v_outcome := progression.evaluate_score(
        v_result.obtained_marks,
        v_result.total_marks,
        70
    );

    v_next_chapter := progression.get_next_chapter(
        v_result.chapter_id
    );

    IF v_outcome = 'PASSED' THEN
        IF v_next_chapter IS NULL THEN
            v_action := 'NO_NEXT_CHAPTER';
        ELSE
            v_action := 'PREREQUISITE_PENDING';
        END IF;

    ELSIF v_outcome = 'FAILED'
          AND v_policy.recommend_revision THEN
        v_action := 'REVISION_RECOMMENDED';

    ELSE
        v_action := 'KEEP_LOCKED';
    END IF;

    SELECT COALESCE(MAX(evaluation_number), 0) + 1
    INTO v_evaluation_number
    FROM progression.progression_evaluations
    WHERE result_id = p_result_id;

    INSERT INTO progression.progression_evaluations (
        result_id,
        enrolment_id,
        syllabus_version_id,
        chapter_id,
        next_chapter_id,
        policy_id,
        evaluation_number,
        obtained_marks,
        total_marks,
        threshold_percentage,
        comparison_operator,
        evaluation_outcome,
        progression_action
    )
    VALUES (
        p_result_id,
        v_result.enrolment_id,
        v_result.syllabus_version_id,
        v_result.chapter_id,
        v_next_chapter,
        v_policy.policy_id,
        v_evaluation_number,
        v_result.obtained_marks,
        v_result.total_marks,
        70,
        'GT',
        v_outcome,
        v_action
    )
    RETURNING progression_evaluation_id
    INTO v_evaluation_id;

    -- Unlock the next eligible chapter

    IF v_outcome = 'PASSED'
       AND v_next_chapter IS NOT NULL THEN

        IF EXISTS (
            SELECT 1
            FROM progression.student_chapter_access
            WHERE enrolment_id = v_result.enrolment_id
              AND chapter_id = v_next_chapter
              AND access_status = 'UNLOCKED'
        ) THEN

            v_action := 'ALREADY_UNLOCKED';

        ELSIF progression.check_chapter_prerequisites(
            v_result.enrolment_id,
            v_next_chapter
        ) THEN

            UPDATE progression.student_chapter_access
            SET access_status = 'UNLOCKED',
                unlock_method = 'ASSESSMENT_PASSED',
                unlocked_at = CURRENT_TIMESTAMP,
                unlock_reason = 'Assessment score exceeded 70%',
                updated_at = CURRENT_TIMESTAMP
            WHERE enrolment_id = v_result.enrolment_id
              AND chapter_id = v_next_chapter
              AND access_status = 'LOCKED'
            RETURNING chapter_access_id
            INTO v_access_id;

            IF FOUND THEN

                v_action := 'NEXT_CHAPTER_UNLOCKED';

                INSERT INTO progression.chapter_unlock_history (
                    chapter_access_id,
                    progression_evaluation_id,
                    previous_status,
                    new_status,
                    change_source,
                    change_reason
                )
                VALUES (
                    v_access_id,
                    v_evaluation_id,
                    'LOCKED',
                    'UNLOCKED',
                    'ASSESSMENT_PASSED',
                    'Student exceeded the required threshold'
                );

            END IF;

        END IF;

    END IF;

    -- Recommend revision for unsuccessful students

    IF v_outcome = 'FAILED'
       AND v_policy.recommend_revision THEN

        INSERT INTO learning.revision_history (
            enrolment_id,
            topic_id,
            revision_type,
            revision_reason,
            revision_status,
            recommended_at
        )
        SELECT
            v_result.enrolment_id,
            t.topic_id,
            'ASSESSMENT_BASED',
            'Chapter assessment score below 70%',
            'PENDING',
            CURRENT_TIMESTAMP
        FROM academic.topics t
        WHERE t.chapter_id = v_result.chapter_id
          AND t.status = 'PUBLISHED'
          AND NOT EXISTS (
              SELECT 1
              FROM learning.revision_history rh
              WHERE rh.enrolment_id =
                    v_result.enrolment_id
                AND rh.topic_id = t.topic_id
                AND rh.revision_type =
                    'ASSESSMENT_BASED'
                AND rh.revision_status IN (
                    'PENDING', 'IN_PROGRESS'
                )
          );

    END IF;

    UPDATE progression.progression_evaluations
    SET progression_action = v_action
    WHERE progression_evaluation_id = v_evaluation_id;

    RETURN v_evaluation_id;

END;
$$;


--
-- TOC entry 423 (class 1255 OID 18787)
-- Name: validate_chapter_prerequisite(); Type: FUNCTION; Schema: progression; Owner: -
--

CREATE FUNCTION progression.validate_chapter_prerequisite() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_chapter_number INTEGER;
    v_prerequisite_number INTEGER;
BEGIN

    SELECT chapter_number
    INTO v_chapter_number
    FROM academic.chapters
    WHERE chapter_id = NEW.chapter_id;

    SELECT chapter_number
    INTO v_prerequisite_number
    FROM academic.chapters
    WHERE chapter_id = NEW.prerequisite_chapter_id;

    IF v_chapter_number IS NULL
       OR v_prerequisite_number IS NULL THEN

        RAISE EXCEPTION 'Invalid chapter reference';

    END IF;

    IF v_prerequisite_number >= v_chapter_number THEN

        RAISE EXCEPTION
            'Prerequisite must come before the target chapter';

    END IF;

    RETURN NEW;

END;
$$;


--
-- TOC entry 500 (class 1255 OID 22444)
-- Name: admin_allocate_teacher(uuid, uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: school; Owner: -
--

CREATE FUNCTION school.admin_allocate_teacher(p_actor uuid, p_tenant uuid, p_teacher uuid, p_section uuid, p_subject uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_id UUID;
BEGIN

    IF NOT identity.can_admin_onboard(p_actor,p_tenant,'TEACHER_MANAGE') THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF NOT identity.is_active_tenant_role(
        p_teacher,p_tenant,'TEACHER'
    ) THEN
        RETURN jsonb_build_object('status','NOT_FOUND');
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM academic.sections sec
        JOIN school.schools sc
          ON sc.school_id = sec.school_id
        JOIN academic.classes c
          ON c.class_id = sec.class_id
        JOIN academic.class_subjects cs
          ON cs.class_id = sec.class_id
         AND cs.board_version_id = c.board_version_id
        WHERE sec.section_id = p_section
          AND cs.class_subject_id = p_subject
          AND sc.tenant_id = p_tenant
          AND sc.status = 'ACTIVE'
          AND sec.status = 'ACTIVE'
          AND c.status = 'ACTIVE'
          AND cs.status = 'ACTIVE'
          AND (
              sec.stream_id IS NULL
              OR EXISTS (
                  SELECT 1
                  FROM academic.stream_subjects ss
                  WHERE ss.stream_id = sec.stream_id
                    AND ss.class_subject_id = p_subject
                    AND ss.status = 'ACTIVE'
              )
          )
    ) THEN
        RETURN jsonb_build_object('status','NOT_FOUND');
    END IF;

    INSERT INTO school.teacher_assignments (
        teacher_id,
        section_id,
        class_subject_id,
        is_active
    )
    VALUES (
        p_teacher,
        p_section,
        p_subject,
        TRUE
    )
    ON CONFLICT (
        teacher_id,section_id,class_subject_id
    )
    DO UPDATE SET is_active = TRUE
    RETURNING teacher_assignment_id INTO v_id;

    RETURN jsonb_build_object(
        'status','ALLOCATED',
        'teacherAssignmentId',v_id
    );
END;
$$;


--
-- TOC entry 497 (class 1255 OID 22440)
-- Name: admin_enrol_student(uuid, uuid, uuid, uuid, text); Type: FUNCTION; Schema: school; Owner: -
--

CREATE FUNCTION school.admin_enrol_student(p_actor uuid, p_tenant uuid, p_student uuid, p_section uuid, p_admission text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_section RECORD;
    v_enrolment UUID;
    v_syllabus RECORD;
    v_initialized INTEGER := 0;
BEGIN

    IF NOT identity.can_admin_onboard(p_actor,p_tenant,'STUDENT_MANAGE') THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF NOT identity.is_active_tenant_role(
        p_student,p_tenant,'STUDENT'
    ) THEN
        RETURN jsonb_build_object('status','NOT_FOUND');
    END IF;

    IF p_admission IS NULL
       OR length(trim(p_admission)) NOT BETWEEN 1 AND 50
    THEN
        RETURN jsonb_build_object('status','INVALID_INPUT');
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(p_student::text,0)
    );

    SELECT sec.*
    INTO v_section
    FROM academic.sections sec
    JOIN school.schools sc
      ON sc.school_id = sec.school_id
    JOIN academic.classes c
      ON c.class_id = sec.class_id
    WHERE sec.section_id = p_section
      AND sc.tenant_id = p_tenant
      AND sc.status = 'ACTIVE'
      AND sec.status = 'ACTIVE'
      AND c.status = 'ACTIVE'
    FOR UPDATE OF sec;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status','NOT_FOUND');
    END IF;

    IF EXISTS (
        SELECT 1
        FROM school.student_enrolments
        WHERE student_id = p_student
          AND academic_year_id = v_section.academic_year_id
          AND status = 'ACTIVE'
    ) THEN
        RETURN jsonb_build_object('status','ALREADY_EXISTS');
    END IF;

    IF v_section.max_students IS NOT NULL
       AND (
           SELECT COUNT(*)
           FROM school.student_enrolments
           WHERE section_id = p_section
             AND status = 'ACTIVE'
       ) >= v_section.max_students
    THEN
        RETURN jsonb_build_object('status','SECTION_FULL');
    END IF;

    INSERT INTO school.student_enrolments (
        student_id,
        school_id,
        campus_id,
        academic_year_id,
        section_id,
        admission_number,
        enrolment_date,
        status
    )
    VALUES (
        p_student,
        v_section.school_id,
        v_section.campus_id,
        v_section.academic_year_id,
        p_section,
        trim(p_admission),
        (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date,
        'ACTIVE'
    )
    RETURNING enrolment_id INTO v_enrolment;

    FOR v_syllabus IN
        SELECT sv.syllabus_version_id
        FROM academic.syllabus_versions sv
        JOIN academic.class_subjects cs
          ON cs.class_subject_id = sv.class_subject_id
        JOIN academic.classes c
          ON c.class_id = cs.class_id
        JOIN academic.subjects s
          ON s.subject_id = cs.subject_id
         AND s.board_version_id = c.board_version_id
        JOIN academic.board_versions bv
          ON bv.board_version_id = c.board_version_id
        JOIN academic.boards b
          ON b.board_id = bv.board_id
        WHERE cs.class_id = v_section.class_id
          AND cs.board_version_id = c.board_version_id
          AND cs.status = 'ACTIVE'
          AND s.status = 'ACTIVE'
          AND b.status = 'ACTIVE'
          AND bv.status = 'PUBLISHED'
          AND sv.status = 'PUBLISHED'
          AND (
              v_section.stream_id IS NULL
              OR EXISTS (
                  SELECT 1
                  FROM academic.stream_subjects ss
                  WHERE ss.stream_id = v_section.stream_id
                    AND ss.class_subject_id = cs.class_subject_id
                    AND ss.status = 'ACTIVE'
              )
          )
    LOOP

        PERFORM progression.initialize_student_chapter_access(
            v_enrolment,
            v_syllabus.syllabus_version_id
        );

        v_initialized := v_initialized + 1;

    END LOOP;

    RETURN jsonb_build_object(
        'status','CREATED',
        'enrolmentId',v_enrolment,
        'initializedSyllabuses',v_initialized
    );

EXCEPTION
    WHEN unique_violation THEN
        RETURN jsonb_build_object('status','CONFLICT');
END;
$$;


--
-- TOC entry 502 (class 1255 OID 22442)
-- Name: admin_link_parent(uuid, uuid, uuid, uuid, text, boolean); Type: FUNCTION; Schema: school; Owner: -
--

CREATE FUNCTION school.admin_link_parent(p_actor uuid, p_tenant uuid, p_parent uuid, p_student uuid, p_relationship text, p_primary boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_id UUID;
BEGIN

    IF NOT identity.can_admin_onboard(p_actor,p_tenant,'STUDENT_MANAGE') THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    IF NOT identity.is_active_tenant_role(
        p_parent,p_tenant,'PARENT'
    ) OR NOT identity.is_active_tenant_role(
        p_student,p_tenant,'STUDENT'
    ) THEN
        RETURN jsonb_build_object('status','NOT_FOUND');
    END IF;

    IF p_parent = p_student
       OR p_relationship IS NULL
       OR p_relationship NOT IN (
           'FATHER','MOTHER','GUARDIAN','OTHER'
       )
    THEN
        RETURN jsonb_build_object('status','INVALID_INPUT');
    END IF;

    INSERT INTO school.parent_student_links (
        parent_id,
        student_id,
        relationship_type,
        is_primary_contact,
        is_verified,
        verified_by
    )
    VALUES (
        p_parent,
        p_student,
        p_relationship,
        COALESCE(p_primary,FALSE),
        FALSE,
        NULL
    )
    ON CONFLICT (parent_id,student_id)
    DO NOTHING
    RETURNING parent_student_link_id INTO v_id;

    IF v_id IS NULL THEN
        RETURN jsonb_build_object('status','ALREADY_EXISTS');
    END IF;

    RETURN jsonb_build_object(
        'status','CREATED',
        'linkId',v_id,
        'verified',FALSE
    );
END;
$$;


--
-- TOC entry 503 (class 1255 OID 22443)
-- Name: admin_verify_parent(uuid, uuid, uuid); Type: FUNCTION; Schema: school; Owner: -
--

CREATE FUNCTION school.admin_verify_parent(p_actor uuid, p_tenant uuid, p_link uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN

    IF NOT identity.can_admin_onboard(p_actor,p_tenant,'STUDENT_MANAGE') THEN
        RETURN jsonb_build_object('status','FORBIDDEN');
    END IF;

    UPDATE school.parent_student_links ps
    SET is_verified = TRUE,
        verified_by = p_actor
    WHERE ps.parent_student_link_id = p_link
      AND identity.is_active_tenant_role(
          ps.parent_id,p_tenant,'PARENT'
      )
      AND identity.is_active_tenant_role(
          ps.student_id,p_tenant,'STUDENT'
      );

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status','NOT_FOUND');
    END IF;

    RETURN jsonb_build_object('status','VERIFIED');
END;
$$;


--
-- TOC entry 487 (class 1255 OID 22423)
-- Name: can_access_student_enrolment(uuid, uuid, uuid); Type: FUNCTION; Schema: school; Owner: -
--

CREATE FUNCTION school.can_access_student_enrolment(p_actor uuid, p_tenant uuid, p_enrolment uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM school.student_enrolments e
        JOIN school.schools sc
          ON sc.school_id = e.school_id
        JOIN identity.users actor
          ON actor.user_id = p_actor
        JOIN identity.users student
          ON student.user_id = e.student_id
        JOIN identity.tenants tn
          ON tn.tenant_id = sc.tenant_id
        WHERE e.enrolment_id = p_enrolment
          AND sc.tenant_id = p_tenant
          AND actor.tenant_id = p_tenant
          AND student.tenant_id = p_tenant
          AND actor.account_status = 'ACTIVE'
          AND student.account_status = 'ACTIVE'
          AND tn.status = 'ACTIVE'
          AND sc.status = 'ACTIVE'
          AND e.status = 'ACTIVE'
          AND (
              (
                  e.student_id = p_actor
                  AND EXISTS (
                      SELECT 1
                      FROM identity.user_roles ur
                      JOIN identity.roles r
                        ON r.role_id = ur.role_id
                      WHERE ur.user_id = p_actor
                        AND r.role_name = 'STUDENT'
                        AND ur.scope_type = 'TENANT'
                        AND ur.scope_id = p_tenant
                  )
              )
              OR EXISTS (
                  SELECT 1
                  FROM school.parent_student_links ps
                  JOIN identity.user_roles ur
                    ON ur.user_id = ps.parent_id
                  JOIN identity.roles r
                    ON r.role_id = ur.role_id
                  WHERE ps.parent_id = p_actor
                    AND ps.student_id = e.student_id
                    AND ps.is_verified IS TRUE
                    AND r.role_name = 'PARENT'
                    AND ur.scope_type = 'TENANT'
                    AND ur.scope_id = p_tenant
              )
          )
    );
$$;


--
-- TOC entry 484 (class 1255 OID 22428)
-- Name: can_manage_subject(uuid, uuid, uuid, uuid, text); Type: FUNCTION; Schema: school; Owner: -
--

CREATE FUNCTION school.can_manage_subject(p_actor uuid, p_tenant uuid, p_section uuid, p_subject uuid, p_permission text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM academic.sections sec
        JOIN school.schools sc
          ON sc.school_id = sec.school_id
        JOIN academic.class_subjects cs
          ON cs.class_id = sec.class_id
        JOIN identity.users u
          ON u.user_id = p_actor
        JOIN identity.tenants tn
          ON tn.tenant_id = sc.tenant_id
        JOIN identity.user_roles ur
          ON ur.user_id = u.user_id
        JOIN identity.roles r
          ON r.role_id = ur.role_id
        JOIN identity.role_permissions rp
          ON rp.role_id = r.role_id
        JOIN identity.permissions p
          ON p.permission_id = rp.permission_id
        WHERE sec.section_id = p_section
          AND cs.class_subject_id = p_subject
          AND sc.tenant_id = p_tenant
          AND u.tenant_id = p_tenant
          AND u.account_status = 'ACTIVE'
          AND tn.status = 'ACTIVE'
          AND sc.status = 'ACTIVE'
          AND sec.status = 'ACTIVE'
          AND cs.status = 'ACTIVE'
          AND p.permission_code = p_permission
          AND (
              sec.stream_id IS NULL
              OR EXISTS (
                  SELECT 1
                  FROM academic.stream_subjects ss
                  WHERE ss.stream_id = sec.stream_id
                    AND ss.class_subject_id = p_subject
                    AND ss.status = 'ACTIVE'
              )
          )
          AND (
              (
                  ur.scope_type = 'TENANT'
                  AND ur.scope_id = p_tenant
              )
              OR (
                  ur.scope_type = 'SCHOOL'
                  AND ur.scope_id = sc.school_id
              )
          )
          AND (
              r.role_name IN (
                  'ACADEMIC_COORDINATOR',
                  'SCHOOL_ADMIN'
              )
              OR (
                  r.role_name = 'TEACHER'
                  AND EXISTS (
                      SELECT 1
                      FROM school.teacher_assignments ta
                      WHERE ta.teacher_id = p_actor
                        AND ta.section_id = p_section
                        AND ta.class_subject_id = p_subject
                        AND ta.is_active IS TRUE
                  )
              )
          )
    );
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- TOC entry 248 (class 1259 OID 16898)
-- Name: academic_years; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.academic_years (
    academic_year_id uuid DEFAULT gen_random_uuid() NOT NULL,
    school_id uuid NOT NULL,
    year_name character varying(30) NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    status character varying(20) DEFAULT 'UPCOMING'::character varying,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT academic_years_check CHECK ((end_date > start_date)),
    CONSTRAINT academic_years_status_check CHECK (((status)::text = ANY ((ARRAY['UPCOMING'::character varying, 'ACTIVE'::character varying, 'COMPLETED'::character varying])::text[])))
);


--
-- TOC entry 251 (class 1259 OID 16974)
-- Name: board_versions; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.board_versions (
    board_version_id uuid DEFAULT gen_random_uuid() NOT NULL,
    board_id uuid NOT NULL,
    version_name character varying(100) NOT NULL,
    academic_session character varying(30) NOT NULL,
    medium character varying(50),
    grading_scheme character varying(100),
    exam_model character varying(150),
    official_reference text,
    effective_from date,
    effective_to date,
    status character varying(20) DEFAULT 'DRAFT'::character varying,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT board_versions_check CHECK (((effective_to IS NULL) OR (effective_from IS NULL) OR (effective_to >= effective_from))),
    CONSTRAINT board_versions_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'UNDER_REVIEW'::character varying, 'APPROVED'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[])))
);


--
-- TOC entry 250 (class 1259 OID 16958)
-- Name: boards; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.boards (
    board_id uuid DEFAULT gen_random_uuid() NOT NULL,
    board_code character varying(30) NOT NULL,
    board_name character varying(150) NOT NULL,
    jurisdiction character varying(100),
    description text,
    status character varying(20) DEFAULT 'ACTIVE'::character varying,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT boards_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- TOC entry 260 (class 1259 OID 17277)
-- Name: chapters; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.chapters (
    chapter_id uuid DEFAULT gen_random_uuid() NOT NULL,
    syllabus_version_id uuid NOT NULL,
    unit_id uuid NOT NULL,
    chapter_number integer NOT NULL,
    chapter_title character varying(200) NOT NULL,
    description text,
    estimated_duration_minutes integer,
    difficulty_level character varying(20) DEFAULT 'MEDIUM'::character varying NOT NULL,
    is_assessment_required boolean DEFAULT true NOT NULL,
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chapters_chapter_number_check CHECK ((chapter_number > 0)),
    CONSTRAINT chapters_difficulty_level_check CHECK (((difficulty_level)::text = ANY ((ARRAY['EASY'::character varying, 'MEDIUM'::character varying, 'HARD'::character varying])::text[]))),
    CONSTRAINT chapters_estimated_duration_minutes_check CHECK ((estimated_duration_minutes > 0)),
    CONSTRAINT chapters_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[])))
);


--
-- TOC entry 256 (class 1259 OID 17142)
-- Name: class_subjects; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.class_subjects (
    class_subject_id uuid DEFAULT gen_random_uuid() NOT NULL,
    board_version_id uuid NOT NULL,
    class_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    is_mandatory boolean DEFAULT true NOT NULL,
    display_order integer DEFAULT 1 NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT class_subjects_display_order_check CHECK ((display_order > 0)),
    CONSTRAINT class_subjects_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- TOC entry 252 (class 1259 OID 16997)
-- Name: classes; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.classes (
    class_id uuid DEFAULT gen_random_uuid() NOT NULL,
    board_version_id uuid NOT NULL,
    class_number smallint NOT NULL,
    class_name character varying(50) NOT NULL,
    description text,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT classes_class_number_check CHECK (((class_number >= 9) AND (class_number <= 12))),
    CONSTRAINT classes_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- TOC entry 262 (class 1259 OID 17344)
-- Name: learning_outcomes; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.learning_outcomes (
    learning_outcome_id uuid DEFAULT gen_random_uuid() NOT NULL,
    topic_id uuid NOT NULL,
    outcome_code character varying(50) NOT NULL,
    outcome_description text NOT NULL,
    cognitive_level character varying(30),
    display_order integer DEFAULT 1 NOT NULL,
    is_mandatory boolean DEFAULT true NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT learning_outcomes_cognitive_level_check CHECK (((cognitive_level)::text = ANY ((ARRAY['REMEMBER'::character varying, 'UNDERSTAND'::character varying, 'APPLY'::character varying, 'ANALYZE'::character varying, 'EVALUATE'::character varying, 'CREATE'::character varying])::text[]))),
    CONSTRAINT learning_outcomes_display_order_check CHECK ((display_order > 0)),
    CONSTRAINT learning_outcomes_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- TOC entry 254 (class 1259 OID 17053)
-- Name: sections; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.sections (
    section_id uuid DEFAULT gen_random_uuid() NOT NULL,
    school_id uuid NOT NULL,
    campus_id uuid,
    academic_year_id uuid NOT NULL,
    class_id uuid NOT NULL,
    stream_id uuid,
    section_name character varying(30) NOT NULL,
    max_students integer DEFAULT 60,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT sections_max_students_check CHECK ((max_students > 0)),
    CONSTRAINT sections_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- TOC entry 257 (class 1259 OID 17180)
-- Name: stream_subjects; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.stream_subjects (
    stream_subject_id uuid DEFAULT gen_random_uuid() NOT NULL,
    class_id uuid NOT NULL,
    stream_id uuid NOT NULL,
    class_subject_id uuid NOT NULL,
    is_mandatory boolean DEFAULT true NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT stream_subjects_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- TOC entry 253 (class 1259 OID 17021)
-- Name: streams; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.streams (
    stream_id uuid DEFAULT gen_random_uuid() NOT NULL,
    class_id uuid NOT NULL,
    stream_code character varying(30) NOT NULL,
    stream_name character varying(100) NOT NULL,
    description text,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT streams_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- TOC entry 255 (class 1259 OID 17112)
-- Name: subjects; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.subjects (
    subject_id uuid DEFAULT gen_random_uuid() NOT NULL,
    board_version_id uuid NOT NULL,
    subject_code character varying(50) NOT NULL,
    subject_name character varying(150) NOT NULL,
    description text,
    subject_type character varying(30) DEFAULT 'THEORY'::character varying NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT subjects_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[]))),
    CONSTRAINT subjects_subject_type_check CHECK (((subject_type)::text = ANY ((ARRAY['THEORY'::character varying, 'PRACTICAL'::character varying, 'THEORY_AND_PRACTICAL'::character varying])::text[])))
);


--
-- TOC entry 258 (class 1259 OID 17208)
-- Name: syllabus_versions; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.syllabus_versions (
    syllabus_version_id uuid DEFAULT gen_random_uuid() NOT NULL,
    class_subject_id uuid NOT NULL,
    version_number integer DEFAULT 1 NOT NULL,
    syllabus_title character varying(200) NOT NULL,
    description text,
    official_reference text,
    language_code character varying(15) DEFAULT 'en'::character varying NOT NULL,
    effective_from date,
    effective_to date,
    status character varying(30) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_by uuid,
    approved_by uuid,
    approved_at timestamp with time zone,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT syllabus_versions_check CHECK (((effective_to IS NULL) OR (effective_from IS NULL) OR (effective_to >= effective_from))),
    CONSTRAINT syllabus_versions_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'UNDER_REVIEW'::character varying, 'APPROVED'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT syllabus_versions_version_number_check CHECK ((version_number > 0))
);


--
-- TOC entry 261 (class 1259 OID 17311)
-- Name: topics; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.topics (
    topic_id uuid DEFAULT gen_random_uuid() NOT NULL,
    chapter_id uuid NOT NULL,
    topic_number integer NOT NULL,
    topic_title character varying(200) NOT NULL,
    description text,
    estimated_duration_minutes integer,
    difficulty_level character varying(20) DEFAULT 'MEDIUM'::character varying NOT NULL,
    is_mandatory boolean DEFAULT true NOT NULL,
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT topics_difficulty_level_check CHECK (((difficulty_level)::text = ANY ((ARRAY['EASY'::character varying, 'MEDIUM'::character varying, 'HARD'::character varying])::text[]))),
    CONSTRAINT topics_estimated_duration_minutes_check CHECK ((estimated_duration_minutes > 0)),
    CONSTRAINT topics_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT topics_topic_number_check CHECK ((topic_number > 0))
);


--
-- TOC entry 259 (class 1259 OID 17247)
-- Name: units; Type: TABLE; Schema: academic; Owner: -
--

CREATE TABLE academic.units (
    unit_id uuid DEFAULT gen_random_uuid() NOT NULL,
    syllabus_version_id uuid NOT NULL,
    unit_number integer NOT NULL,
    unit_title character varying(200) NOT NULL,
    description text,
    estimated_duration_minutes integer,
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT units_estimated_duration_minutes_check CHECK ((estimated_duration_minutes > 0)),
    CONSTRAINT units_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT units_unit_number_check CHECK ((unit_number > 0))
);


--
-- TOC entry 337 (class 1259 OID 19785)
-- Name: ai_content_reviews; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.ai_content_reviews (
    ai_review_id uuid DEFAULT gen_random_uuid() NOT NULL,
    generated_content_id uuid NOT NULL,
    reviewer_id uuid NOT NULL,
    accuracy_score numeric(5,2),
    curriculum_alignment_score numeric(5,2),
    review_status character varying(20) NOT NULL,
    feedback text,
    reviewed_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ai_content_reviews_accuracy_score_check CHECK (((accuracy_score >= (0)::numeric) AND (accuracy_score <= (100)::numeric))),
    CONSTRAINT ai_content_reviews_curriculum_alignment_score_check CHECK (((curriculum_alignment_score >= (0)::numeric) AND (curriculum_alignment_score <= (100)::numeric))),
    CONSTRAINT ai_content_reviews_review_status_check CHECK (((review_status)::text = ANY ((ARRAY['APPROVED'::character varying, 'REJECTED'::character varying, 'REVISION_REQUIRED'::character varying])::text[])))
);


--
-- TOC entry 333 (class 1259 OID 19680)
-- Name: ai_models; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.ai_models (
    model_id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider_name character varying(100) NOT NULL,
    model_name character varying(150) NOT NULL,
    model_version character varying(100),
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 341 (class 1259 OID 19890)
-- Name: ai_tutor_messages; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.ai_tutor_messages (
    tutor_message_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tutor_session_id uuid NOT NULL,
    sender_type character varying(20) NOT NULL,
    message_text text NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ai_tutor_messages_sender_type_check CHECK (((sender_type)::text = ANY ((ARRAY['STUDENT'::character varying, 'AI'::character varying, 'SYSTEM'::character varying])::text[])))
);


--
-- TOC entry 340 (class 1259 OID 19865)
-- Name: ai_tutor_sessions; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.ai_tutor_sessions (
    tutor_session_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    model_id uuid,
    topic_id uuid,
    started_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    ended_at timestamp with time zone,
    status character varying(20) DEFAULT 'ACTIVE'::character varying
);


--
-- TOC entry 338 (class 1259 OID 19811)
-- Name: ai_usage_logs; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.ai_usage_logs (
    usage_log_id uuid DEFAULT gen_random_uuid() NOT NULL,
    generation_request_id uuid,
    model_id uuid,
    input_tokens bigint DEFAULT 0,
    output_tokens bigint DEFAULT 0,
    estimated_cost numeric(14,6),
    currency_code character(3) DEFAULT 'USD'::bpchar,
    processing_time_ms bigint,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ai_usage_logs_estimated_cost_check CHECK ((estimated_cost >= (0)::numeric)),
    CONSTRAINT ai_usage_logs_input_tokens_check CHECK ((input_tokens >= 0)),
    CONSTRAINT ai_usage_logs_output_tokens_check CHECK ((output_tokens >= 0))
);


--
-- TOC entry 391 (class 1259 OID 21258)
-- Name: document_extractions; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.document_extractions (
    extraction_id uuid DEFAULT gen_random_uuid() NOT NULL,
    document_id uuid NOT NULL,
    extraction_version integer DEFAULT 1 NOT NULL,
    extraction_method character varying(30) NOT NULL,
    extracted_text text,
    structured_content jsonb DEFAULT '{}'::jsonb NOT NULL,
    page_content jsonb DEFAULT '[]'::jsonb NOT NULL,
    extracted_images jsonb DEFAULT '[]'::jsonb NOT NULL,
    extracted_tables jsonb DEFAULT '[]'::jsonb NOT NULL,
    detected_language character varying(20),
    word_count integer,
    extraction_confidence numeric(5,2),
    extraction_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    error_message text,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT document_extractions_check CHECK (((completed_at IS NULL) OR ((started_at IS NOT NULL) AND (completed_at >= started_at)))),
    CONSTRAINT document_extractions_extraction_confidence_check CHECK (((extraction_confidence >= (0)::numeric) AND (extraction_confidence <= (100)::numeric))),
    CONSTRAINT document_extractions_extraction_method_check CHECK (((extraction_method)::text = ANY ((ARRAY['DIRECT_TEXT'::character varying, 'OCR'::character varying, 'DOCUMENT_PARSER'::character varying, 'SLIDE_PARSER'::character varying, 'SPREADSHEET_PARSER'::character varying, 'AI_ASSISTED'::character varying, 'HYBRID'::character varying])::text[]))),
    CONSTRAINT document_extractions_extraction_status_check CHECK (((extraction_status)::text = ANY ((ARRAY['PENDING'::character varying, 'PROCESSING'::character varying, 'COMPLETED'::character varying, 'FAILED'::character varying])::text[]))),
    CONSTRAINT document_extractions_extraction_version_check CHECK ((extraction_version > 0)),
    CONSTRAINT document_extractions_word_count_check CHECK ((word_count >= 0))
);


--
-- TOC entry 336 (class 1259 OID 19761)
-- Name: generated_contents; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.generated_contents (
    generated_content_id uuid DEFAULT gen_random_uuid() NOT NULL,
    generation_request_id uuid NOT NULL,
    content_type character varying(50) NOT NULL,
    generated_text text,
    generated_data jsonb,
    asset_id uuid,
    review_status character varying(20) DEFAULT 'PENDING'::character varying,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT generated_contents_review_status_check CHECK (((review_status)::text = ANY ((ARRAY['PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'PUBLISHED'::character varying])::text[])))
);


--
-- TOC entry 335 (class 1259 OID 19716)
-- Name: generation_requests; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.generation_requests (
    generation_request_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    requested_by uuid,
    model_id uuid,
    prompt_template_id uuid,
    syllabus_version_id uuid,
    chapter_id uuid,
    request_type character varying(50) NOT NULL,
    input_data jsonb DEFAULT '{}'::jsonb NOT NULL,
    request_status character varying(20) DEFAULT 'PENDING'::character varying,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    completed_at timestamp with time zone,
    CONSTRAINT generation_requests_request_status_check CHECK (((request_status)::text = ANY ((ARRAY['PENDING'::character varying, 'PROCESSING'::character varying, 'COMPLETED'::character varying, 'FAILED'::character varying, 'CANCELLED'::character varying])::text[])))
);


--
-- TOC entry 334 (class 1259 OID 19693)
-- Name: prompt_templates; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.prompt_templates (
    prompt_template_id uuid DEFAULT gen_random_uuid() NOT NULL,
    template_name character varying(200) NOT NULL,
    template_type character varying(50) NOT NULL,
    prompt_text text NOT NULL,
    version_number integer DEFAULT 1,
    created_by uuid,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT prompt_templates_version_number_check CHECK ((version_number > 0))
);


--
-- TOC entry 396 (class 1259 OID 21539)
-- Name: scene_audio_tracks; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.scene_audio_tracks (
    audio_track_id uuid DEFAULT gen_random_uuid() NOT NULL,
    scene_id uuid NOT NULL,
    voice_profile_id uuid,
    audio_asset_id uuid,
    language_code character varying(20) NOT NULL,
    track_type character varying(30) DEFAULT 'NARRATION'::character varying NOT NULL,
    track_version integer DEFAULT 1 NOT NULL,
    spoken_text text,
    audio_format character varying(20) DEFAULT 'MP3'::character varying,
    duration_seconds numeric(12,3),
    sample_rate integer,
    volume_level numeric(4,2) DEFAULT 1.00 NOT NULL,
    speaking_rate numeric(4,2) DEFAULT 1.00 NOT NULL,
    word_timestamps jsonb DEFAULT '[]'::jsonb NOT NULL,
    audio_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    generation_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    error_message text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT scene_audio_tracks_check CHECK ((((generation_status)::text <> 'COMPLETED'::text) OR (audio_asset_id IS NOT NULL))),
    CONSTRAINT scene_audio_tracks_duration_seconds_check CHECK ((duration_seconds > (0)::numeric)),
    CONSTRAINT scene_audio_tracks_generation_status_check CHECK (((generation_status)::text = ANY ((ARRAY['PENDING'::character varying, 'GENERATING'::character varying, 'COMPLETED'::character varying, 'FAILED'::character varying])::text[]))),
    CONSTRAINT scene_audio_tracks_sample_rate_check CHECK ((sample_rate > 0)),
    CONSTRAINT scene_audio_tracks_speaking_rate_check CHECK (((speaking_rate >= 0.25) AND (speaking_rate <= 4.00))),
    CONSTRAINT scene_audio_tracks_track_type_check CHECK (((track_type)::text = ANY ((ARRAY['NARRATION'::character varying, 'BACKGROUND_MUSIC'::character varying, 'SOUND_EFFECT'::character varying, 'ALTERNATIVE_NARRATION'::character varying])::text[]))),
    CONSTRAINT scene_audio_tracks_track_version_check CHECK ((track_version > 0)),
    CONSTRAINT scene_audio_tracks_volume_level_check CHECK (((volume_level >= (0)::numeric) AND (volume_level <= (2)::numeric)))
);


--
-- TOC entry 390 (class 1259 OID 21206)
-- Name: source_documents; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.source_documents (
    document_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    uploaded_by uuid NOT NULL,
    asset_id uuid NOT NULL,
    topic_id uuid,
    document_title character varying(255) NOT NULL,
    original_filename character varying(500) NOT NULL,
    document_type character varying(30) NOT NULL,
    mime_type character varying(150),
    file_size_bytes bigint,
    file_checksum character varying(128),
    source_language character varying(20),
    page_count integer,
    document_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    document_status character varying(30) DEFAULT 'UPLOADED'::character varying NOT NULL,
    validation_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    error_message text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT source_documents_document_status_check CHECK (((document_status)::text = ANY ((ARRAY['UPLOADED'::character varying, 'PROCESSING'::character varying, 'READY'::character varying, 'FAILED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT source_documents_document_type_check CHECK (((document_type)::text = ANY ((ARRAY['PDF'::character varying, 'DOC'::character varying, 'DOCX'::character varying, 'PPT'::character varying, 'PPTX'::character varying, 'TXT'::character varying, 'XLS'::character varying, 'XLSX'::character varying, 'CSV'::character varying, 'HTML'::character varying, 'RTF'::character varying, 'ODT'::character varying, 'ODP'::character varying, 'ODS'::character varying, 'MARKDOWN'::character varying, 'IMAGE'::character varying, 'OTHER'::character varying])::text[]))),
    CONSTRAINT source_documents_file_size_bytes_check CHECK ((file_size_bytes > 0)),
    CONSTRAINT source_documents_page_count_check CHECK ((page_count > 0)),
    CONSTRAINT source_documents_validation_status_check CHECK (((validation_status)::text = ANY ((ARRAY['PENDING'::character varying, 'VALIDATED'::character varying, 'REJECTED'::character varying, 'QUARANTINED'::character varying])::text[])))
);


--
-- TOC entry 339 (class 1259 OID 19835)
-- Name: student_recommendations; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.student_recommendations (
    recommendation_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    chapter_id uuid,
    topic_id uuid,
    recommendation_type character varying(50) NOT NULL,
    recommendation_text text NOT NULL,
    confidence_score numeric(5,2),
    status character varying(20) DEFAULT 'PENDING'::character varying,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT student_recommendations_confidence_score_check CHECK (((confidence_score >= (0)::numeric) AND (confidence_score <= (100)::numeric)))
);


--
-- TOC entry 393 (class 1259 OID 21336)
-- Name: video_generation_jobs; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.video_generation_jobs (
    video_job_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    document_id uuid NOT NULL,
    extraction_id uuid,
    requested_by uuid NOT NULL,
    topic_id uuid,
    lesson_id uuid,
    voice_profile_id uuid,
    video_title character varying(255) NOT NULL,
    narration_language character varying(20) DEFAULT 'en'::character varying NOT NULL,
    subtitle_languages text[] DEFAULT ARRAY['en'::text] NOT NULL,
    video_style character varying(40) DEFAULT 'ANIMATED_EXPLANATION'::character varying NOT NULL,
    content_mode character varying(30) DEFAULT 'FULL_CONTENT'::character varying NOT NULL,
    target_duration_seconds integer,
    resolution character varying(20) DEFAULT '1080p'::character varying NOT NULL,
    aspect_ratio character varying(10) DEFAULT '16:9'::character varying NOT NULL,
    include_subtitles boolean DEFAULT true NOT NULL,
    include_diagrams boolean DEFAULT true NOT NULL,
    include_examples boolean DEFAULT true NOT NULL,
    include_summary boolean DEFAULT true NOT NULL,
    teacher_instructions text,
    generation_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    progress_percentage numeric(5,2) DEFAULT 0 NOT NULL,
    current_stage character varying(40) DEFAULT 'QUEUED'::character varying NOT NULL,
    job_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    retry_count integer DEFAULT 0 NOT NULL,
    max_retries integer DEFAULT 3 NOT NULL,
    estimated_cost numeric(14,4),
    actual_cost numeric(14,4),
    currency_code character(3) DEFAULT 'INR'::bpchar NOT NULL,
    final_video_asset_id uuid,
    published_content_version_id uuid,
    error_message text,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT video_generation_jobs_actual_cost_check CHECK ((actual_cost >= (0)::numeric)),
    CONSTRAINT video_generation_jobs_aspect_ratio_check CHECK (((aspect_ratio)::text = ANY ((ARRAY['16:9'::character varying, '9:16'::character varying, '1:1'::character varying, '4:3'::character varying])::text[]))),
    CONSTRAINT video_generation_jobs_check CHECK ((((job_status)::text <> ALL ((ARRAY['COMPLETED'::character varying, 'PUBLISHED'::character varying])::text[])) OR ((final_video_asset_id IS NOT NULL) AND (progress_percentage = (100)::numeric) AND (completed_at IS NOT NULL)))),
    CONSTRAINT video_generation_jobs_check1 CHECK ((((job_status)::text <> 'PUBLISHED'::text) OR (published_content_version_id IS NOT NULL))),
    CONSTRAINT video_generation_jobs_check2 CHECK (((completed_at IS NULL) OR ((started_at IS NOT NULL) AND (completed_at >= started_at)))),
    CONSTRAINT video_generation_jobs_content_mode_check CHECK (((content_mode)::text = ANY ((ARRAY['FULL_CONTENT'::character varying, 'SUMMARY'::character varying, 'SIMPLIFIED'::character varying, 'DETAILED_EXPLANATION'::character varying, 'CUSTOM'::character varying])::text[]))),
    CONSTRAINT video_generation_jobs_current_stage_check CHECK (((current_stage)::text = ANY ((ARRAY['QUEUED'::character varying, 'DOCUMENT_VALIDATION'::character varying, 'TEXT_EXTRACTION'::character varying, 'CONTENT_ANALYSIS'::character varying, 'SCRIPT_GENERATION'::character varying, 'SCRIPT_REVIEW'::character varying, 'SCENE_GENERATION'::character varying, 'VISUAL_GENERATION'::character varying, 'AUDIO_GENERATION'::character varying, 'SUBTITLE_GENERATION'::character varying, 'VIDEO_RENDERING'::character varying, 'QUALITY_CHECK'::character varying, 'TEACHER_REVIEW'::character varying, 'READY'::character varying, 'PUBLISHED'::character varying, 'FAILED'::character varying])::text[]))),
    CONSTRAINT video_generation_jobs_estimated_cost_check CHECK ((estimated_cost >= (0)::numeric)),
    CONSTRAINT video_generation_jobs_job_status_check CHECK (((job_status)::text = ANY ((ARRAY['PENDING'::character varying, 'PROCESSING'::character varying, 'UNDER_REVIEW'::character varying, 'COMPLETED'::character varying, 'FAILED'::character varying, 'CANCELLED'::character varying, 'PUBLISHED'::character varying])::text[]))),
    CONSTRAINT video_generation_jobs_max_retries_check CHECK ((max_retries >= 0)),
    CONSTRAINT video_generation_jobs_progress_percentage_check CHECK (((progress_percentage >= (0)::numeric) AND (progress_percentage <= (100)::numeric))),
    CONSTRAINT video_generation_jobs_resolution_check CHECK (((resolution)::text = ANY ((ARRAY['480p'::character varying, '720p'::character varying, '1080p'::character varying, '1440p'::character varying, '2160p'::character varying])::text[]))),
    CONSTRAINT video_generation_jobs_retry_count_check CHECK ((retry_count >= 0)),
    CONSTRAINT video_generation_jobs_target_duration_seconds_check CHECK ((target_duration_seconds > 0)),
    CONSTRAINT video_generation_jobs_video_style_check CHECK (((video_style)::text = ANY ((ARRAY['ANIMATED_EXPLANATION'::character varying, 'SLIDE_PRESENTATION'::character varying, 'WHITEBOARD'::character varying, 'AI_AVATAR'::character varying, 'INFOGRAPHIC'::character varying, 'SCREENCAST'::character varying, 'STORY_BASED'::character varying, 'DOCUMENTARY'::character varying, 'MIXED'::character varying, 'CUSTOM'::character varying])::text[])))
);


--
-- TOC entry 397 (class 1259 OID 21592)
-- Name: video_render_jobs; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.video_render_jobs (
    render_job_id uuid DEFAULT gen_random_uuid() NOT NULL,
    video_job_id uuid NOT NULL,
    script_id uuid NOT NULL,
    render_version integer DEFAULT 1 NOT NULL,
    render_engine character varying(100),
    output_format character varying(20) DEFAULT 'MP4'::character varying NOT NULL,
    resolution character varying(20) DEFAULT '1080p'::character varying NOT NULL,
    frame_rate integer DEFAULT 30 NOT NULL,
    video_codec character varying(50) DEFAULT 'H264'::character varying,
    audio_codec character varying(50) DEFAULT 'AAC'::character varying,
    render_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    render_progress numeric(5,2) DEFAULT 0 NOT NULL,
    output_video_asset_id uuid,
    thumbnail_asset_id uuid,
    subtitle_asset_id uuid,
    output_duration_seconds numeric(12,3),
    output_file_size_bytes bigint,
    render_status character varying(30) DEFAULT 'QUEUED'::character varying NOT NULL,
    quality_check_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    quality_check_details jsonb DEFAULT '{}'::jsonb NOT NULL,
    retry_count integer DEFAULT 0 NOT NULL,
    error_message text,
    render_logs jsonb DEFAULT '[]'::jsonb NOT NULL,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT video_render_jobs_check CHECK ((((render_status)::text <> 'COMPLETED'::text) OR ((output_video_asset_id IS NOT NULL) AND (render_progress = (100)::numeric) AND (completed_at IS NOT NULL)))),
    CONSTRAINT video_render_jobs_check1 CHECK (((completed_at IS NULL) OR ((started_at IS NOT NULL) AND (completed_at >= started_at)))),
    CONSTRAINT video_render_jobs_frame_rate_check CHECK (((frame_rate >= 1) AND (frame_rate <= 120))),
    CONSTRAINT video_render_jobs_output_duration_seconds_check CHECK ((output_duration_seconds > (0)::numeric)),
    CONSTRAINT video_render_jobs_output_file_size_bytes_check CHECK ((output_file_size_bytes > 0)),
    CONSTRAINT video_render_jobs_output_format_check CHECK (((output_format)::text = ANY ((ARRAY['MP4'::character varying, 'WEBM'::character varying, 'MOV'::character varying, 'MKV'::character varying])::text[]))),
    CONSTRAINT video_render_jobs_quality_check_status_check CHECK (((quality_check_status)::text = ANY ((ARRAY['PENDING'::character varying, 'PASSED'::character varying, 'FAILED'::character varying])::text[]))),
    CONSTRAINT video_render_jobs_render_progress_check CHECK (((render_progress >= (0)::numeric) AND (render_progress <= (100)::numeric))),
    CONSTRAINT video_render_jobs_render_status_check CHECK (((render_status)::text = ANY ((ARRAY['QUEUED'::character varying, 'RENDERING'::character varying, 'COMPLETED'::character varying, 'FAILED'::character varying, 'CANCELLED'::character varying])::text[]))),
    CONSTRAINT video_render_jobs_render_version_check CHECK ((render_version > 0)),
    CONSTRAINT video_render_jobs_retry_count_check CHECK ((retry_count >= 0))
);


--
-- TOC entry 395 (class 1259 OID 21494)
-- Name: video_scenes; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.video_scenes (
    scene_id uuid DEFAULT gen_random_uuid() NOT NULL,
    script_id uuid NOT NULL,
    scene_number integer NOT NULL,
    scene_title character varying(255),
    scene_type character varying(40) DEFAULT 'EXPLANATION'::character varying NOT NULL,
    narration_text text,
    on_screen_text text,
    visual_description text,
    visual_generation_prompt text,
    visual_asset_id uuid,
    source_references jsonb DEFAULT '[]'::jsonb NOT NULL,
    scene_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    animation_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    transition_type character varying(50) DEFAULT 'FADE'::character varying,
    start_time_seconds numeric(12,3),
    end_time_seconds numeric(12,3),
    duration_seconds numeric(12,3),
    scene_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    error_message text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT video_scenes_check CHECK (((end_time_seconds IS NULL) OR ((start_time_seconds IS NOT NULL) AND (end_time_seconds > start_time_seconds)))),
    CONSTRAINT video_scenes_duration_seconds_check CHECK ((duration_seconds > (0)::numeric)),
    CONSTRAINT video_scenes_end_time_seconds_check CHECK ((end_time_seconds > (0)::numeric)),
    CONSTRAINT video_scenes_scene_number_check CHECK ((scene_number > 0)),
    CONSTRAINT video_scenes_scene_status_check CHECK (((scene_status)::text = ANY ((ARRAY['PENDING'::character varying, 'GENERATING'::character varying, 'GENERATED'::character varying, 'APPROVED'::character varying, 'FAILED'::character varying, 'REJECTED'::character varying])::text[]))),
    CONSTRAINT video_scenes_scene_type_check CHECK (((scene_type)::text = ANY ((ARRAY['INTRODUCTION'::character varying, 'EXPLANATION'::character varying, 'DIAGRAM'::character varying, 'ANIMATION'::character varying, 'SLIDE'::character varying, 'EXAMPLE'::character varying, 'DEMONSTRATION'::character varying, 'AI_AVATAR'::character varying, 'QUESTION'::character varying, 'SUMMARY'::character varying, 'CONCLUSION'::character varying, 'CUSTOM'::character varying])::text[]))),
    CONSTRAINT video_scenes_start_time_seconds_check CHECK ((start_time_seconds >= (0)::numeric))
);


--
-- TOC entry 394 (class 1259 OID 21447)
-- Name: video_scripts; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.video_scripts (
    script_id uuid DEFAULT gen_random_uuid() NOT NULL,
    video_job_id uuid NOT NULL,
    script_version integer DEFAULT 1 NOT NULL,
    script_title character varying(255) NOT NULL,
    language_code character varying(20) NOT NULL,
    full_script text NOT NULL,
    introduction text,
    conclusion text,
    learning_objectives jsonb DEFAULT '[]'::jsonb NOT NULL,
    key_concepts jsonb DEFAULT '[]'::jsonb NOT NULL,
    source_references jsonb DEFAULT '[]'::jsonb NOT NULL,
    script_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    estimated_duration_seconds integer,
    script_status character varying(30) DEFAULT 'DRAFT'::character varying NOT NULL,
    reviewed_by uuid,
    review_comments text,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT video_scripts_check CHECK ((((script_status)::text <> ALL ((ARRAY['APPROVED'::character varying, 'REJECTED'::character varying])::text[])) OR ((reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL)))),
    CONSTRAINT video_scripts_estimated_duration_seconds_check CHECK ((estimated_duration_seconds > 0)),
    CONSTRAINT video_scripts_script_status_check CHECK (((script_status)::text = ANY ((ARRAY['DRAFT'::character varying, 'UNDER_REVIEW'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT video_scripts_script_version_check CHECK ((script_version > 0))
);


--
-- TOC entry 398 (class 1259 OID 21682)
-- Name: v_video_generation_dashboard; Type: VIEW; Schema: ai_content; Owner: -
--

CREATE VIEW ai_content.v_video_generation_dashboard WITH (security_invoker='true') AS
 SELECT j.video_job_id,
    j.tenant_id,
    j.video_title,
    d.document_title,
    d.document_type,
    j.requested_by,
    j.topic_id,
    j.lesson_id,
    j.narration_language,
    j.video_style,
    j.content_mode,
    j.current_stage,
    j.job_status,
    j.progress_percentage,
    j.retry_count,
    j.estimated_cost,
    j.actual_cost,
    j.currency_code,
    j.final_video_asset_id,
    j.created_at,
    j.started_at,
    j.completed_at,
    j.updated_at,
    ( SELECT count(*) AS count
           FROM ai_content.video_scripts s
          WHERE (s.video_job_id = j.video_job_id)) AS total_script_versions,
    ( SELECT count(*) AS count
           FROM (ai_content.video_scenes sc
             JOIN ai_content.video_scripts s ON ((s.script_id = sc.script_id)))
          WHERE ((s.video_job_id = j.video_job_id) AND (s.script_version = ( SELECT max(s2.script_version) AS max
                   FROM ai_content.video_scripts s2
                  WHERE (s2.video_job_id = j.video_job_id))))) AS latest_script_scene_count,
    ( SELECT count(*) AS count
           FROM ai_content.video_render_jobs r
          WHERE ((r.video_job_id = j.video_job_id) AND ((r.render_status)::text = 'COMPLETED'::text))) AS completed_renders
   FROM (ai_content.video_generation_jobs j
     JOIN ai_content.source_documents d ON ((d.document_id = j.document_id)));


--
-- TOC entry 392 (class 1259 OID 21298)
-- Name: voice_profiles; Type: TABLE; Schema: ai_content; Owner: -
--

CREATE TABLE ai_content.voice_profiles (
    voice_profile_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    voice_name character varying(150) NOT NULL,
    provider_name character varying(100) NOT NULL,
    provider_voice_id character varying(255) NOT NULL,
    language_code character varying(20) NOT NULL,
    accent character varying(100),
    voice_gender character varying(30) DEFAULT 'UNSPECIFIED'::character varying,
    voice_style character varying(50) DEFAULT 'TEACHER'::character varying,
    speaking_rate numeric(4,2) DEFAULT 1.00 NOT NULL,
    pitch_adjustment numeric(5,2) DEFAULT 0,
    preview_audio_asset_id uuid,
    voice_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT voice_profiles_speaking_rate_check CHECK (((speaking_rate >= 0.25) AND (speaking_rate <= 4.00))),
    CONSTRAINT voice_profiles_voice_gender_check CHECK (((voice_gender)::text = ANY ((ARRAY['MALE'::character varying, 'FEMALE'::character varying, 'NEUTRAL'::character varying, 'UNSPECIFIED'::character varying])::text[])))
);


--
-- TOC entry 358 (class 1259 OID 20292)
-- Name: learning_risk_flags; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.learning_risk_flags (
    risk_flag_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    risk_type character varying(50) NOT NULL,
    risk_level character varying(20) NOT NULL,
    risk_description text,
    status character varying(20) DEFAULT 'OPEN'::character varying,
    detected_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    resolved_at timestamp with time zone,
    CONSTRAINT learning_risk_flags_risk_level_check CHECK (((risk_level)::text = ANY ((ARRAY['LOW'::character varying, 'MEDIUM'::character varying, 'HIGH'::character varying, 'CRITICAL'::character varying])::text[])))
);


--
-- TOC entry 359 (class 1259 OID 20312)
-- Name: report_definitions; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.report_definitions (
    report_definition_id uuid DEFAULT gen_random_uuid() NOT NULL,
    report_code character varying(100) NOT NULL,
    report_name character varying(200) NOT NULL,
    report_type character varying(50),
    configuration jsonb DEFAULT '{}'::jsonb,
    is_active boolean DEFAULT true
);


--
-- TOC entry 360 (class 1259 OID 20327)
-- Name: report_runs; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.report_runs (
    report_run_id uuid DEFAULT gen_random_uuid() NOT NULL,
    report_definition_id uuid NOT NULL,
    requested_by uuid,
    parameters jsonb DEFAULT '{}'::jsonb,
    report_status character varying(20) DEFAULT 'PENDING'::character varying,
    output_asset_id uuid,
    requested_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    completed_at timestamp with time zone
);


--
-- TOC entry 356 (class 1259 OID 20243)
-- Name: student_daily_metrics; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.student_daily_metrics (
    metric_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    metric_date date NOT NULL,
    study_duration_seconds bigint DEFAULT 0,
    lessons_completed integer DEFAULT 0,
    topics_completed integer DEFAULT 0,
    chapters_completed integer DEFAULT 0,
    assessments_attempted integer DEFAULT 0,
    average_score numeric(7,4),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT student_daily_metrics_study_duration_seconds_check CHECK ((study_duration_seconds >= 0))
);


--
-- TOC entry 357 (class 1259 OID 20266)
-- Name: student_subject_metrics; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.student_subject_metrics (
    metric_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    class_subject_id uuid NOT NULL,
    average_score numeric(7,4),
    completion_percentage numeric(7,4),
    assessments_completed integer DEFAULT 0,
    chapters_unlocked integer DEFAULT 0,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT student_subject_metrics_average_score_check CHECK (((average_score >= (0)::numeric) AND (average_score <= (100)::numeric))),
    CONSTRAINT student_subject_metrics_completion_percentage_check CHECK (((completion_percentage >= (0)::numeric) AND (completion_percentage <= (100)::numeric)))
);


--
-- TOC entry 249 (class 1259 OID 16920)
-- Name: student_enrolments; Type: TABLE; Schema: school; Owner: -
--

CREATE TABLE school.student_enrolments (
    enrolment_id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid NOT NULL,
    school_id uuid NOT NULL,
    campus_id uuid,
    academic_year_id uuid NOT NULL,
    admission_number character varying(50) NOT NULL,
    enrolment_date date DEFAULT CURRENT_DATE NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    section_id uuid,
    CONSTRAINT student_enrolments_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'TRANSFERRED'::character varying, 'WITHDRAWN'::character varying, 'COMPLETED'::character varying])::text[])))
);


--
-- TOC entry 365 (class 1259 OID 20374)
-- Name: v_school_enrolment_summary; Type: VIEW; Schema: analytics; Owner: -
--

CREATE VIEW analytics.v_school_enrolment_summary AS
 SELECT school_id,
    academic_year_id,
    count(*) AS total_enrolments,
    count(*) FILTER (WHERE ((status)::text = 'ACTIVE'::text)) AS active_enrolments
   FROM school.student_enrolments
  GROUP BY school_id, academic_year_id;


--
-- TOC entry 289 (class 1259 OID 18334)
-- Name: assessment_attempts; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.assessment_attempts (
    attempt_id uuid DEFAULT gen_random_uuid() NOT NULL,
    assessment_id uuid NOT NULL,
    enrolment_id uuid NOT NULL,
    attempt_number integer DEFAULT 1 NOT NULL,
    started_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    submitted_at timestamp with time zone,
    expires_at timestamp with time zone,
    time_spent_seconds integer DEFAULT 0 NOT NULL,
    attempt_status character varying(30) DEFAULT 'IN_PROGRESS'::character varying NOT NULL,
    device_info text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT assessment_attempts_attempt_number_check CHECK ((attempt_number > 0)),
    CONSTRAINT assessment_attempts_attempt_status_check CHECK (((attempt_status)::text = ANY ((ARRAY['IN_PROGRESS'::character varying, 'SUBMITTED'::character varying, 'AUTO_SUBMITTED'::character varying, 'UNDER_EVALUATION'::character varying, 'EVALUATED'::character varying, 'CANCELLED'::character varying])::text[]))),
    CONSTRAINT assessment_attempts_check CHECK (((submitted_at IS NULL) OR (submitted_at >= started_at))),
    CONSTRAINT assessment_attempts_check1 CHECK (((expires_at IS NULL) OR (expires_at > started_at))),
    CONSTRAINT assessment_attempts_time_spent_seconds_check CHECK ((time_spent_seconds >= 0))
);


--
-- TOC entry 292 (class 1259 OID 18463)
-- Name: assessment_results; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.assessment_results (
    result_id uuid DEFAULT gen_random_uuid() NOT NULL,
    attempt_id uuid NOT NULL,
    total_marks numeric(10,2) NOT NULL,
    obtained_marks numeric(10,2) NOT NULL,
    percentage numeric(12,6) GENERATED ALWAYS AS (((obtained_marks * 100.0) / total_marks)) STORED,
    correct_answers integer DEFAULT 0 NOT NULL,
    incorrect_answers integer DEFAULT 0 NOT NULL,
    unanswered_questions integer DEFAULT 0 NOT NULL,
    grade character varying(20),
    result_status character varying(30) DEFAULT 'PROVISIONAL'::character varying NOT NULL,
    feedback text,
    finalized_by uuid,
    finalized_at timestamp with time zone,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT assessment_results_check CHECK ((obtained_marks <= total_marks)),
    CONSTRAINT assessment_results_check1 CHECK ((((result_status)::text <> ALL ((ARRAY['FINALIZED'::character varying, 'PUBLISHED'::character varying])::text[])) OR (finalized_at IS NOT NULL))),
    CONSTRAINT assessment_results_check2 CHECK ((((result_status)::text <> 'PUBLISHED'::text) OR (published_at IS NOT NULL))),
    CONSTRAINT assessment_results_correct_answers_check CHECK ((correct_answers >= 0)),
    CONSTRAINT assessment_results_incorrect_answers_check CHECK ((incorrect_answers >= 0)),
    CONSTRAINT assessment_results_obtained_marks_check CHECK ((obtained_marks >= (0)::numeric)),
    CONSTRAINT assessment_results_result_status_check CHECK (((result_status)::text = ANY ((ARRAY['PROVISIONAL'::character varying, 'FINALIZED'::character varying, 'PUBLISHED'::character varying, 'WITHHELD'::character varying])::text[]))),
    CONSTRAINT assessment_results_total_marks_check CHECK ((total_marks > (0)::numeric)),
    CONSTRAINT assessment_results_unanswered_questions_check CHECK ((unanswered_questions >= 0))
);


--
-- TOC entry 361 (class 1259 OID 20355)
-- Name: v_student_assessment_performance; Type: VIEW; Schema: analytics; Owner: -
--

CREATE VIEW analytics.v_student_assessment_performance AS
 SELECT aa.enrolment_id,
    count(ar.result_id) AS total_assessments,
    round(avg(ar.percentage), 2) AS average_percentage,
    max(ar.percentage) AS highest_percentage,
    min(ar.percentage) AS lowest_percentage,
    count(*) FILTER (WHERE ((ar.obtained_marks * (100)::numeric) > (ar.total_marks * (70)::numeric))) AS above_70_count
   FROM (assessment.assessment_attempts aa
     JOIN assessment.assessment_results ar ON ((ar.attempt_id = aa.attempt_id)))
  WHERE ((ar.result_status)::text = ANY ((ARRAY['FINALIZED'::character varying, 'PUBLISHED'::character varying])::text[]))
  GROUP BY aa.enrolment_id;


--
-- TOC entry 305 (class 1259 OID 18944)
-- Name: assignment_grades; Type: TABLE; Schema: assignment; Owner: -
--

CREATE TABLE assignment.assignment_grades (
    assignment_grade_id uuid DEFAULT gen_random_uuid() NOT NULL,
    submission_id uuid NOT NULL,
    graded_by uuid NOT NULL,
    obtained_marks numeric(10,2) NOT NULL,
    total_marks numeric(10,2) NOT NULL,
    percentage numeric(12,6) GENERATED ALWAYS AS (((obtained_marks * 100.0) / total_marks)) STORED,
    feedback text,
    grade character varying(10),
    graded_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT assignment_grades_check CHECK (((obtained_marks >= (0)::numeric) AND (obtained_marks <= total_marks))),
    CONSTRAINT assignment_grades_total_marks_check CHECK ((total_marks > (0)::numeric))
);


--
-- TOC entry 303 (class 1259 OID 18892)
-- Name: assignment_submissions; Type: TABLE; Schema: assignment; Owner: -
--

CREATE TABLE assignment.assignment_submissions (
    submission_id uuid DEFAULT gen_random_uuid() NOT NULL,
    assignment_id uuid NOT NULL,
    enrolment_id uuid NOT NULL,
    attempt_number integer DEFAULT 1 NOT NULL,
    submission_text text,
    submitted_at timestamp with time zone,
    submission_status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT assignment_submissions_attempt_number_check CHECK ((attempt_number > 0)),
    CONSTRAINT assignment_submissions_submission_status_check CHECK (((submission_status)::text = ANY ((ARRAY['DRAFT'::character varying, 'SUBMITTED'::character varying, 'LATE'::character varying, 'UNDER_REVIEW'::character varying, 'GRADED'::character varying, 'RETURNED'::character varying])::text[])))
);


--
-- TOC entry 364 (class 1259 OID 20369)
-- Name: v_student_assignment_summary; Type: VIEW; Schema: analytics; Owner: -
--

CREATE VIEW analytics.v_student_assignment_summary AS
 SELECT s.enrolment_id,
    count(DISTINCT s.assignment_id) AS assignments_attempted,
    count(g.assignment_grade_id) AS graded_submissions,
    round(avg(g.percentage), 2) AS average_grade_percentage
   FROM (assignment.assignment_submissions s
     LEFT JOIN assignment.assignment_grades g ON ((g.submission_id = s.submission_id)))
  WHERE ((s.submission_status)::text <> 'DRAFT'::text)
  GROUP BY s.enrolment_id;


--
-- TOC entry 310 (class 1259 OID 19089)
-- Name: attendance_records; Type: TABLE; Schema: attendance; Owner: -
--

CREATE TABLE attendance.attendance_records (
    attendance_record_id uuid DEFAULT gen_random_uuid() NOT NULL,
    attendance_session_id uuid NOT NULL,
    enrolment_id uuid NOT NULL,
    attendance_status character varying(20) NOT NULL,
    check_in_at timestamp with time zone,
    check_out_at timestamp with time zone,
    remarks text,
    recorded_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT attendance_records_attendance_status_check CHECK (((attendance_status)::text = ANY ((ARRAY['PRESENT'::character varying, 'ABSENT'::character varying, 'LATE'::character varying, 'EXCUSED'::character varying, 'HALF_DAY'::character varying])::text[])))
);


--
-- TOC entry 309 (class 1259 OID 19054)
-- Name: attendance_sessions; Type: TABLE; Schema: attendance; Owner: -
--

CREATE TABLE attendance.attendance_sessions (
    attendance_session_id uuid DEFAULT gen_random_uuid() NOT NULL,
    school_id uuid NOT NULL,
    section_id uuid NOT NULL,
    class_subject_id uuid,
    attendance_date date NOT NULL,
    session_type character varying(20) NOT NULL,
    recorded_by uuid,
    status character varying(20) DEFAULT 'OPEN'::character varying,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT attendance_sessions_session_type_check CHECK (((session_type)::text = ANY ((ARRAY['DAILY'::character varying, 'SUBJECT'::character varying, 'PRACTICAL'::character varying, 'ONLINE'::character varying])::text[]))),
    CONSTRAINT attendance_sessions_status_check CHECK (((status)::text = ANY ((ARRAY['OPEN'::character varying, 'FINALIZED'::character varying, 'CANCELLED'::character varying])::text[])))
);


--
-- TOC entry 362 (class 1259 OID 20360)
-- Name: v_student_attendance_summary; Type: VIEW; Schema: analytics; Owner: -
--

CREATE VIEW analytics.v_student_attendance_summary AS
 SELECT ar.enrolment_id,
    count(*) AS total_sessions,
    count(*) FILTER (WHERE ((ar.attendance_status)::text = 'PRESENT'::text)) AS present_sessions,
    count(*) FILTER (WHERE ((ar.attendance_status)::text = 'ABSENT'::text)) AS absent_sessions,
    count(*) FILTER (WHERE ((ar.attendance_status)::text = 'LATE'::text)) AS late_sessions,
    round((((count(*) FILTER (WHERE ((ar.attendance_status)::text = ANY ((ARRAY['PRESENT'::character varying, 'LATE'::character varying])::text[]))))::numeric * 100.0) / (NULLIF(count(*), 0))::numeric), 2) AS attendance_percentage
   FROM (attendance.attendance_records ar
     JOIN attendance.attendance_sessions ats ON ((ats.attendance_session_id = ar.attendance_session_id)))
  WHERE (((ats.status)::text = 'FINALIZED'::text) AND ((ats.session_type)::text = 'DAILY'::text))
  GROUP BY ar.enrolment_id;


--
-- TOC entry 295 (class 1259 OID 18590)
-- Name: student_chapter_access; Type: TABLE; Schema: progression; Owner: -
--

CREATE TABLE progression.student_chapter_access (
    chapter_access_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    chapter_id uuid NOT NULL,
    access_status character varying(20) DEFAULT 'LOCKED'::character varying NOT NULL,
    unlock_method character varying(30),
    unlocked_at timestamp with time zone,
    unlocked_by uuid,
    unlock_reason text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT student_chapter_access_access_status_check CHECK (((access_status)::text = ANY ((ARRAY['LOCKED'::character varying, 'UNLOCKED'::character varying])::text[]))),
    CONSTRAINT student_chapter_access_check CHECK (((((access_status)::text = 'LOCKED'::text) AND (unlocked_at IS NULL) AND (unlock_method IS NULL)) OR (((access_status)::text = 'UNLOCKED'::text) AND (unlocked_at IS NOT NULL) AND (unlock_method IS NOT NULL)))),
    CONSTRAINT student_chapter_access_unlock_method_check CHECK (((unlock_method)::text = ANY ((ARRAY['INITIAL_ACCESS'::character varying, 'ASSESSMENT_PASSED'::character varying, 'FACULTY_OVERRIDE'::character varying, 'ADMIN_OVERRIDE'::character varying])::text[])))
);


--
-- TOC entry 363 (class 1259 OID 20365)
-- Name: v_student_progression_summary; Type: VIEW; Schema: analytics; Owner: -
--

CREATE VIEW analytics.v_student_progression_summary AS
 SELECT enrolment_id,
    count(*) AS total_chapters,
    count(*) FILTER (WHERE ((access_status)::text = 'UNLOCKED'::text)) AS unlocked_chapters,
    count(*) FILTER (WHERE ((access_status)::text = 'LOCKED'::text)) AS locked_chapters
   FROM progression.student_chapter_access
  GROUP BY enrolment_id;


--
-- TOC entry 291 (class 1259 OID 18421)
-- Name: answer_evaluations; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.answer_evaluations (
    evaluation_id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_answer_id uuid NOT NULL,
    evaluation_number integer DEFAULT 1 NOT NULL,
    evaluation_type character varying(30) NOT NULL,
    evaluated_by uuid,
    awarded_marks numeric(8,2) DEFAULT 0 NOT NULL,
    penalty_marks numeric(8,2) DEFAULT 0 NOT NULL,
    is_correct boolean,
    feedback text,
    evaluation_details jsonb,
    evaluation_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    is_final boolean DEFAULT false NOT NULL,
    evaluated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    scoring_breakdown jsonb DEFAULT '{}'::jsonb NOT NULL,
    evaluation_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT answer_evaluations_awarded_marks_check CHECK ((awarded_marks >= (0)::numeric)),
    CONSTRAINT answer_evaluations_check CHECK (((is_final = false) OR ((evaluation_status)::text = 'APPROVED'::text))),
    CONSTRAINT answer_evaluations_evaluation_number_check CHECK ((evaluation_number > 0)),
    CONSTRAINT answer_evaluations_evaluation_status_check CHECK (((evaluation_status)::text = ANY ((ARRAY['PENDING'::character varying, 'COMPLETED'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying])::text[]))),
    CONSTRAINT answer_evaluations_evaluation_type_check CHECK (((evaluation_type)::text = ANY ((ARRAY['AUTOMATIC'::character varying, 'MANUAL'::character varying, 'AI_ASSISTED'::character varying, 'RE_EVALUATION'::character varying])::text[]))),
    CONSTRAINT answer_evaluations_penalty_marks_check CHECK ((penalty_marks >= (0)::numeric))
);


--
-- TOC entry 288 (class 1259 OID 18291)
-- Name: assessment_questions; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.assessment_questions (
    assessment_question_id uuid DEFAULT gen_random_uuid() NOT NULL,
    assessment_id uuid NOT NULL,
    syllabus_version_id uuid NOT NULL,
    assessment_section_id uuid,
    question_id uuid NOT NULL,
    question_order integer NOT NULL,
    marks numeric(8,2) NOT NULL,
    negative_marks numeric(8,2) DEFAULT 0 NOT NULL,
    is_mandatory boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    question_settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    time_limit_seconds integer,
    hint_enabled boolean DEFAULT false NOT NULL,
    CONSTRAINT assessment_questions_check CHECK ((negative_marks <= marks)),
    CONSTRAINT assessment_questions_marks_check CHECK ((marks > (0)::numeric)),
    CONSTRAINT assessment_questions_negative_marks_check CHECK ((negative_marks >= (0)::numeric)),
    CONSTRAINT assessment_questions_question_order_check CHECK ((question_order > 0)),
    CONSTRAINT assessment_questions_time_limit_seconds_check CHECK ((time_limit_seconds > 0))
);


--
-- TOC entry 287 (class 1259 OID 18264)
-- Name: assessment_sections; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.assessment_sections (
    assessment_section_id uuid DEFAULT gen_random_uuid() NOT NULL,
    assessment_id uuid NOT NULL,
    section_name character varying(100) NOT NULL,
    instructions text,
    section_order integer NOT NULL,
    total_marks numeric(10,2) NOT NULL,
    required_question_count integer,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT assessment_sections_required_question_count_check CHECK ((required_question_count > 0)),
    CONSTRAINT assessment_sections_section_order_check CHECK ((section_order > 0)),
    CONSTRAINT assessment_sections_total_marks_check CHECK ((total_marks > (0)::numeric))
);


--
-- TOC entry 286 (class 1259 OID 18209)
-- Name: assessments; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.assessments (
    assessment_id uuid DEFAULT gen_random_uuid() NOT NULL,
    syllabus_version_id uuid NOT NULL,
    chapter_id uuid,
    school_id uuid,
    assessment_title character varying(255) NOT NULL,
    description text,
    instructions text,
    assessment_type character varying(30) NOT NULL,
    total_marks numeric(10,2) NOT NULL,
    duration_minutes integer,
    passing_percentage numeric(5,2),
    max_attempts integer,
    shuffle_questions boolean DEFAULT false NOT NULL,
    shuffle_options boolean DEFAULT false NOT NULL,
    is_progression_assessment boolean DEFAULT false NOT NULL,
    available_from timestamp with time zone,
    available_until timestamp with time zone,
    status character varying(30) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    topic_id uuid,
    unit_id uuid,
    is_final_course_assessment boolean DEFAULT false NOT NULL,
    delivery_mode character varying(30) DEFAULT 'STANDARD'::character varying NOT NULL,
    assessment_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    show_immediate_feedback boolean DEFAULT false NOT NULL,
    allow_question_navigation boolean DEFAULT true NOT NULL,
    show_correct_answers boolean DEFAULT false NOT NULL,
    allow_hints boolean DEFAULT false NOT NULL,
    CONSTRAINT assessments_assessment_type_check CHECK (((assessment_type)::text = ANY ((ARRAY['QUIZ'::character varying, 'PRACTICE_TEST'::character varying, 'TOPIC_TEST'::character varying, 'CHAPTER_TEST'::character varying, 'UNIT_TEST'::character varying, 'MOCK_EXAM'::character varying, 'MID_TERM'::character varying, 'FINAL_EXAM'::character varying, 'REASSESSMENT'::character varying])::text[]))),
    CONSTRAINT assessments_check CHECK (((available_until IS NULL) OR (available_from IS NULL) OR (available_until > available_from))),
    CONSTRAINT assessments_check1 CHECK (((is_progression_assessment = false) OR (chapter_id IS NOT NULL))),
    CONSTRAINT assessments_delivery_mode_check CHECK (((delivery_mode)::text = ANY ((ARRAY['STANDARD'::character varying, 'INTERACTIVE'::character varying, 'GAMIFIED'::character varying, 'MIXED'::character varying])::text[]))),
    CONSTRAINT assessments_duration_minutes_check CHECK ((duration_minutes > 0)),
    CONSTRAINT assessments_max_attempts_check CHECK ((max_attempts > 0)),
    CONSTRAINT assessments_passing_percentage_check CHECK (((passing_percentage >= (0)::numeric) AND (passing_percentage <= (100)::numeric))),
    CONSTRAINT assessments_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'UNDER_REVIEW'::character varying, 'APPROVED'::character varying, 'PUBLISHED'::character varying, 'CLOSED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT assessments_total_marks_check CHECK ((total_marks > (0)::numeric)),
    CONSTRAINT chk_gamification_final_mapping CHECK (((NOT is_final_course_assessment) OR ((topic_id IS NULL) AND (unit_id IS NULL) AND (chapter_id IS NULL) AND (NOT is_progression_assessment)))),
    CONSTRAINT chk_gamification_topic_mapping CHECK (((topic_id IS NULL) OR (unit_id IS NOT NULL)))
);


--
-- TOC entry 386 (class 1259 OID 21049)
-- Name: interactive_question_configs; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.interactive_question_configs (
    config_id uuid DEFAULT gen_random_uuid() NOT NULL,
    question_id uuid NOT NULL,
    layout_type character varying(50) NOT NULL,
    layout_data jsonb DEFAULT '{}'::jsonb NOT NULL,
    interaction_rules jsonb DEFAULT '{}'::jsonb NOT NULL,
    display_settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    difficulty_settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    max_moves integer,
    max_duration_seconds integer,
    randomize_layout boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT interactive_question_configs_interaction_rules_check CHECK ((jsonb_typeof(interaction_rules) = 'object'::text)),
    CONSTRAINT interactive_question_configs_layout_data_check CHECK ((jsonb_typeof(layout_data) = 'object'::text)),
    CONSTRAINT interactive_question_configs_max_duration_seconds_check CHECK ((max_duration_seconds > 0)),
    CONSTRAINT interactive_question_configs_max_moves_check CHECK ((max_moves > 0))
);


--
-- TOC entry 410 (class 1259 OID 22234)
-- Name: paper_processing_jobs; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.paper_processing_jobs (
    processing_job_id uuid DEFAULT gen_random_uuid() NOT NULL,
    paper_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    job_type character varying(40) NOT NULL,
    job_status character varying(30) DEFAULT 'QUEUED'::character varying NOT NULL,
    progress_percentage numeric(5,2) DEFAULT 0 NOT NULL,
    extracted_question_count integer DEFAULT 0 NOT NULL,
    mapped_question_count integer DEFAULT 0 NOT NULL,
    matched_question_count integer DEFAULT 0 NOT NULL,
    retry_count integer DEFAULT 0 NOT NULL,
    job_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    job_result jsonb DEFAULT '{}'::jsonb NOT NULL,
    error_message text,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT paper_processing_jobs_check CHECK (((completed_at IS NULL) OR ((started_at IS NOT NULL) AND (completed_at >= started_at)))),
    CONSTRAINT paper_processing_jobs_check1 CHECK ((((job_status)::text <> 'COMPLETED'::text) OR ((completed_at IS NOT NULL) AND (progress_percentage = (100)::numeric)))),
    CONSTRAINT paper_processing_jobs_extracted_question_count_check CHECK ((extracted_question_count >= 0)),
    CONSTRAINT paper_processing_jobs_job_status_check CHECK (((job_status)::text = ANY ((ARRAY['QUEUED'::character varying, 'PROCESSING'::character varying, 'COMPLETED'::character varying, 'FAILED'::character varying, 'CANCELLED'::character varying])::text[]))),
    CONSTRAINT paper_processing_jobs_job_type_check CHECK (((job_type)::text = ANY ((ARRAY['TEXT_EXTRACTION'::character varying, 'OCR'::character varying, 'QUESTION_EXTRACTION'::character varying, 'SYLLABUS_MAPPING'::character varying, 'SIMILARITY_ANALYSIS'::character varying, 'FREQUENCY_CALCULATION'::character varying, 'FULL_PIPELINE'::character varying])::text[]))),
    CONSTRAINT paper_processing_jobs_mapped_question_count_check CHECK ((mapped_question_count >= 0)),
    CONSTRAINT paper_processing_jobs_matched_question_count_check CHECK ((matched_question_count >= 0)),
    CONSTRAINT paper_processing_jobs_progress_percentage_check CHECK (((progress_percentage >= (0)::numeric) AND (progress_percentage <= (100)::numeric))),
    CONSTRAINT paper_processing_jobs_retry_count_check CHECK ((retry_count >= 0))
);


--
-- TOC entry 404 (class 1259 OID 21935)
-- Name: previous_year_papers; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.previous_year_papers (
    paper_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    school_id uuid,
    class_subject_id uuid NOT NULL,
    source_document_id uuid NOT NULL,
    uploaded_by uuid NOT NULL,
    paper_title character varying(255) NOT NULL,
    examination_year smallint NOT NULL,
    examination_month smallint,
    examination_type character varying(40) NOT NULL,
    paper_set character varying(50) DEFAULT 'DEFAULT'::character varying NOT NULL,
    language_code character varying(20) DEFAULT 'en'::character varying NOT NULL,
    total_marks numeric(10,2),
    duration_minutes integer,
    is_official boolean DEFAULT false NOT NULL,
    source_reference text,
    file_checksum character varying(128),
    canonical_paper_key character varying(255) NOT NULL,
    processing_status character varying(30) DEFAULT 'UPLOADED'::character varying NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    paper_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT previous_year_papers_canonical_paper_key_check CHECK ((btrim((canonical_paper_key)::text) <> ''::text)),
    CONSTRAINT previous_year_papers_check CHECK ((((processing_status)::text <> 'APPROVED'::text) OR ((reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL)))),
    CONSTRAINT previous_year_papers_duration_minutes_check CHECK ((duration_minutes > 0)),
    CONSTRAINT previous_year_papers_examination_month_check CHECK (((examination_month >= 1) AND (examination_month <= 12))),
    CONSTRAINT previous_year_papers_examination_type_check CHECK (((examination_type)::text = ANY ((ARRAY['PUBLIC_EXAM'::character varying, 'BOARD_EXAM'::character varying, 'SUPPLEMENTARY'::character varying, 'MODEL_EXAM'::character varying, 'SCHOOL_EXAM'::character varying, 'HALF_YEARLY'::character varying, 'QUARTERLY'::character varying, 'ANNUAL_EXAM'::character varying, 'PRE_BOARD'::character varying, 'OTHER'::character varying])::text[]))),
    CONSTRAINT previous_year_papers_examination_year_check CHECK (((examination_year >= 1900) AND (examination_year <= 2200))),
    CONSTRAINT previous_year_papers_processing_status_check CHECK (((processing_status)::text = ANY ((ARRAY['UPLOADED'::character varying, 'EXTRACTING'::character varying, 'ANALYZING'::character varying, 'UNDER_REVIEW'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'FAILED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT previous_year_papers_total_marks_check CHECK ((total_marks > (0)::numeric))
);


--
-- TOC entry 406 (class 1259 OID 22062)
-- Name: previous_year_question_mappings; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.previous_year_question_mappings (
    mapping_id uuid DEFAULT gen_random_uuid() NOT NULL,
    previous_question_id uuid NOT NULL,
    syllabus_version_id uuid NOT NULL,
    unit_id uuid,
    chapter_id uuid,
    topic_id uuid,
    mapping_method character varying(30) DEFAULT 'AI_ASSISTED'::character varying NOT NULL,
    confidence_score numeric(5,2),
    mapping_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT previous_year_question_mappings_check CHECK ((num_nonnulls(unit_id, chapter_id, topic_id) = 1)),
    CONSTRAINT previous_year_question_mappings_check1 CHECK ((((mapping_status)::text <> 'VERIFIED'::text) OR ((verified_by IS NOT NULL) AND (verified_at IS NOT NULL)))),
    CONSTRAINT previous_year_question_mappings_confidence_score_check CHECK (((confidence_score >= (0)::numeric) AND (confidence_score <= (100)::numeric))),
    CONSTRAINT previous_year_question_mappings_mapping_method_check CHECK (((mapping_method)::text = ANY ((ARRAY['MANUAL'::character varying, 'KEYWORD'::character varying, 'SEMANTIC'::character varying, 'AI_ASSISTED'::character varying])::text[]))),
    CONSTRAINT previous_year_question_mappings_mapping_status_check CHECK (((mapping_status)::text = ANY ((ARRAY['PENDING'::character varying, 'VERIFIED'::character varying, 'REJECTED'::character varying])::text[])))
);


--
-- TOC entry 405 (class 1259 OID 22009)
-- Name: previous_year_questions; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.previous_year_questions (
    previous_question_id uuid DEFAULT gen_random_uuid() NOT NULL,
    paper_id uuid NOT NULL,
    question_type_id uuid,
    linked_question_id uuid,
    question_number character varying(50) NOT NULL,
    section_name character varying(100),
    question_text text NOT NULL,
    normalized_question_text text,
    question_hash character varying(128),
    marks numeric(10,2),
    source_page_number integer,
    question_asset_id uuid,
    extracted_options jsonb DEFAULT '[]'::jsonb NOT NULL,
    model_answer text,
    marking_scheme jsonb DEFAULT '{}'::jsonb NOT NULL,
    extraction_confidence numeric(5,2),
    review_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT previous_year_questions_check CHECK ((((review_status)::text <> 'APPROVED'::text) OR ((reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL)))),
    CONSTRAINT previous_year_questions_extraction_confidence_check CHECK (((extraction_confidence >= (0)::numeric) AND (extraction_confidence <= (100)::numeric))),
    CONSTRAINT previous_year_questions_marks_check CHECK ((marks > (0)::numeric)),
    CONSTRAINT previous_year_questions_question_text_check CHECK ((btrim(question_text) <> ''::text)),
    CONSTRAINT previous_year_questions_review_status_check CHECK (((review_status)::text = ANY ((ARRAY['PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'NEEDS_CORRECTION'::character varying])::text[]))),
    CONSTRAINT previous_year_questions_source_page_number_check CHECK ((source_page_number > 0))
);


--
-- TOC entry 284 (class 1259 OID 18156)
-- Name: question_answer_keys; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.question_answer_keys (
    answer_key_id uuid DEFAULT gen_random_uuid() NOT NULL,
    question_id uuid NOT NULL,
    answer_data jsonb NOT NULL,
    model_answer text,
    marking_scheme jsonb,
    evaluation_method character varying(30) NOT NULL,
    explanation text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT question_answer_keys_answer_data_check CHECK ((jsonb_typeof(answer_data) = 'object'::text)),
    CONSTRAINT question_answer_keys_evaluation_method_check CHECK (((evaluation_method)::text = ANY ((ARRAY['AUTOMATIC'::character varying, 'MANUAL'::character varying, 'AI_ASSISTED'::character varying])::text[])))
);


--
-- TOC entry 281 (class 1259 OID 18005)
-- Name: question_banks; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.question_banks (
    question_bank_id uuid DEFAULT gen_random_uuid() NOT NULL,
    syllabus_version_id uuid NOT NULL,
    tenant_id uuid,
    bank_name character varying(200) NOT NULL,
    description text,
    visibility character varying(20) DEFAULT 'TENANT'::character varying NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT question_banks_check CHECK ((((visibility)::text = 'GLOBAL'::text) OR (tenant_id IS NOT NULL))),
    CONSTRAINT question_banks_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT question_banks_visibility_check CHECK (((visibility)::text = ANY ((ARRAY['PRIVATE'::character varying, 'TENANT'::character varying, 'GLOBAL'::character varying])::text[])))
);


--
-- TOC entry 409 (class 1259 OID 22192)
-- Name: question_frequency_statistics; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.question_frequency_statistics (
    frequency_id uuid DEFAULT gen_random_uuid() NOT NULL,
    similarity_group_id uuid NOT NULL,
    total_occurrences integer DEFAULT 0 NOT NULL,
    distinct_paper_count integer DEFAULT 0 NOT NULL,
    distinct_year_count integer DEFAULT 0 NOT NULL,
    total_papers_analyzed integer DEFAULT 0 NOT NULL,
    appearance_years smallint[] DEFAULT ARRAY[]::smallint[] NOT NULL,
    first_appeared_year smallint,
    last_appeared_year smallint,
    frequency_percentage numeric(7,2) GENERATED ALWAYS AS (
CASE
    WHEN (total_papers_analyzed > 0) THEN (((distinct_paper_count)::numeric * 100.0) / (total_papers_analyzed)::numeric)
    ELSE (0)::numeric
END) STORED,
    importance_level character varying(20) DEFAULT 'LOW'::character varying NOT NULL,
    average_marks numeric(10,2),
    calculated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT question_frequency_statistics_average_marks_check CHECK ((average_marks >= (0)::numeric)),
    CONSTRAINT question_frequency_statistics_check CHECK ((distinct_paper_count <= total_papers_analyzed)),
    CONSTRAINT question_frequency_statistics_check1 CHECK ((distinct_year_count <= distinct_paper_count)),
    CONSTRAINT question_frequency_statistics_check2 CHECK ((distinct_paper_count <= total_occurrences)),
    CONSTRAINT question_frequency_statistics_check3 CHECK (((first_appeared_year IS NULL) OR (last_appeared_year IS NULL) OR (first_appeared_year <= last_appeared_year))),
    CONSTRAINT question_frequency_statistics_distinct_paper_count_check CHECK ((distinct_paper_count >= 0)),
    CONSTRAINT question_frequency_statistics_distinct_year_count_check CHECK ((distinct_year_count >= 0)),
    CONSTRAINT question_frequency_statistics_importance_level_check CHECK (((importance_level)::text = ANY ((ARRAY['LOW'::character varying, 'MEDIUM'::character varying, 'HIGH'::character varying, 'VERY_HIGH'::character varying])::text[]))),
    CONSTRAINT question_frequency_statistics_total_occurrences_check CHECK ((total_occurrences >= 0)),
    CONSTRAINT question_frequency_statistics_total_papers_analyzed_check CHECK ((total_papers_analyzed >= 0))
);


--
-- TOC entry 388 (class 1259 OID 21124)
-- Name: question_hints; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.question_hints (
    hint_id uuid DEFAULT gen_random_uuid() NOT NULL,
    question_id uuid NOT NULL,
    hint_number integer NOT NULL,
    hint_text text NOT NULL,
    hint_asset_id uuid,
    marks_penalty numeric(10,2) DEFAULT 0 NOT NULL,
    unlock_after_seconds integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT question_hints_hint_number_check CHECK ((hint_number > 0)),
    CONSTRAINT question_hints_marks_penalty_check CHECK ((marks_penalty >= (0)::numeric)),
    CONSTRAINT question_hints_unlock_after_seconds_check CHECK ((unlock_after_seconds >= 0))
);


--
-- TOC entry 389 (class 1259 OID 21159)
-- Name: question_interaction_events; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.question_interaction_events (
    interaction_event_id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_answer_id uuid NOT NULL,
    event_type character varying(40) NOT NULL,
    event_data jsonb DEFAULT '{}'::jsonb NOT NULL,
    event_sequence integer NOT NULL,
    elapsed_seconds integer,
    event_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT question_interaction_events_elapsed_seconds_check CHECK ((elapsed_seconds >= 0)),
    CONSTRAINT question_interaction_events_event_sequence_check CHECK ((event_sequence > 0)),
    CONSTRAINT question_interaction_events_event_type_check CHECK (((event_type)::text = ANY ((ARRAY['QUESTION_STARTED'::character varying, 'OPTION_SELECTED'::character varying, 'ITEM_DRAGGED'::character varying, 'ITEM_DROPPED'::character varying, 'PAIR_MATCHED'::character varying, 'ITEM_REORDERED'::character varying, 'PUZZLE_MOVE'::character varying, 'HOTSPOT_SELECTED'::character varying, 'HINT_REQUESTED'::character varying, 'ANSWER_CHANGED'::character varying, 'QUESTION_RESET'::character varying, 'MEDIA_PLAYED'::character varying, 'QUESTION_COMPLETED'::character varying, 'CUSTOM_EVENT'::character varying])::text[])))
);


--
-- TOC entry 285 (class 1259 OID 18186)
-- Name: question_learning_outcomes; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.question_learning_outcomes (
    question_learning_outcome_id uuid DEFAULT gen_random_uuid() CONSTRAINT question_learning_outcomes_question_learning_outcome_i_not_null NOT NULL,
    question_id uuid NOT NULL,
    learning_outcome_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- TOC entry 283 (class 1259 OID 18126)
-- Name: question_options; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.question_options (
    option_id uuid DEFAULT gen_random_uuid() NOT NULL,
    question_id uuid NOT NULL,
    option_label character varying(10) NOT NULL,
    option_text text NOT NULL,
    option_asset_id uuid,
    display_order integer NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT question_options_display_order_check CHECK ((display_order > 0))
);


--
-- TOC entry 387 (class 1259 OID 21085)
-- Name: question_scoring_rules; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.question_scoring_rules (
    scoring_rule_id uuid DEFAULT gen_random_uuid() NOT NULL,
    question_id uuid NOT NULL,
    scoring_method character varying(30) DEFAULT 'EXACT_MATCH'::character varying NOT NULL,
    scoring_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    partial_marks_enabled boolean DEFAULT false NOT NULL,
    negative_marks_enabled boolean DEFAULT false NOT NULL,
    time_based_scoring boolean DEFAULT false NOT NULL,
    hint_penalty numeric(10,2) DEFAULT 0 NOT NULL,
    incorrect_move_penalty numeric(10,2) DEFAULT 0 NOT NULL,
    minimum_score numeric(10,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT question_scoring_rules_hint_penalty_check CHECK ((hint_penalty >= (0)::numeric)),
    CONSTRAINT question_scoring_rules_incorrect_move_penalty_check CHECK ((incorrect_move_penalty >= (0)::numeric)),
    CONSTRAINT question_scoring_rules_minimum_score_check CHECK ((minimum_score >= (0)::numeric)),
    CONSTRAINT question_scoring_rules_scoring_method_check CHECK (((scoring_method)::text = ANY ((ARRAY['EXACT_MATCH'::character varying, 'PARTIAL_MATCH'::character varying, 'WEIGHTED'::character varying, 'SEQUENCE_MATCH'::character varying, 'PAIR_MATCH'::character varying, 'NUMERICAL_TOLERANCE'::character varying, 'RUBRIC'::character varying, 'MANUAL'::character varying, 'AI_ASSISTED'::character varying, 'CUSTOM'::character varying])::text[])))
);


--
-- TOC entry 407 (class 1259 OID 22114)
-- Name: question_similarity_groups; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.question_similarity_groups (
    similarity_group_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    class_subject_id uuid NOT NULL,
    group_title character varying(255) NOT NULL,
    canonical_question text NOT NULL,
    similarity_type character varying(30) NOT NULL,
    concept_keywords jsonb DEFAULT '[]'::jsonb NOT NULL,
    language_code character varying(20) DEFAULT 'en'::character varying NOT NULL,
    group_status character varying(30) DEFAULT 'DRAFT'::character varying NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT question_similarity_groups_check CHECK ((((group_status)::text <> 'APPROVED'::text) OR ((reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL)))),
    CONSTRAINT question_similarity_groups_group_status_check CHECK (((group_status)::text = ANY ((ARRAY['DRAFT'::character varying, 'UNDER_REVIEW'::character varying, 'APPROVED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT question_similarity_groups_similarity_type_check CHECK (((similarity_type)::text = ANY ((ARRAY['EXACT_MATCH'::character varying, 'NEAR_DUPLICATE'::character varying, 'SEMANTIC_MATCH'::character varying, 'SAME_CONCEPT'::character varying])::text[])))
);


--
-- TOC entry 408 (class 1259 OID 22156)
-- Name: question_similarity_members; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.question_similarity_members (
    similarity_member_id uuid DEFAULT gen_random_uuid() NOT NULL,
    similarity_group_id uuid NOT NULL,
    previous_question_id uuid NOT NULL,
    similarity_score numeric(5,2) NOT NULL,
    match_method character varying(30) NOT NULL,
    match_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT question_similarity_members_check CHECK ((((match_status)::text <> 'VERIFIED'::text) OR ((verified_by IS NOT NULL) AND (verified_at IS NOT NULL)))),
    CONSTRAINT question_similarity_members_match_method_check CHECK (((match_method)::text = ANY ((ARRAY['EXACT_TEXT'::character varying, 'NORMALIZED_TEXT'::character varying, 'SEMANTIC'::character varying, 'MANUAL'::character varying])::text[]))),
    CONSTRAINT question_similarity_members_match_status_check CHECK (((match_status)::text = ANY ((ARRAY['PENDING'::character varying, 'VERIFIED'::character varying, 'REJECTED'::character varying])::text[]))),
    CONSTRAINT question_similarity_members_similarity_score_check CHECK (((similarity_score >= (0)::numeric) AND (similarity_score <= (100)::numeric)))
);


--
-- TOC entry 280 (class 1259 OID 17984)
-- Name: question_types; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.question_types (
    question_type_id uuid DEFAULT gen_random_uuid() NOT NULL,
    type_code character varying(50) NOT NULL,
    type_name character varying(100) NOT NULL,
    description text,
    supports_auto_evaluation boolean DEFAULT false NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    interaction_mode character varying(30) DEFAULT 'STANDARD'::character varying NOT NULL,
    renderer_key character varying(100),
    configuration_schema jsonb DEFAULT '{}'::jsonb NOT NULL,
    response_schema jsonb DEFAULT '{}'::jsonb NOT NULL,
    is_custom boolean DEFAULT false NOT NULL,
    CONSTRAINT question_types_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- TOC entry 282 (class 1259 OID 18048)
-- Name: questions; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.questions (
    question_id uuid DEFAULT gen_random_uuid() NOT NULL,
    question_bank_id uuid NOT NULL,
    syllabus_version_id uuid NOT NULL,
    chapter_id uuid NOT NULL,
    topic_id uuid,
    question_type_id uuid NOT NULL,
    question_text text NOT NULL,
    question_asset_id uuid,
    difficulty_level character varying(20) DEFAULT 'MEDIUM'::character varying NOT NULL,
    default_marks numeric(8,2) DEFAULT 1 NOT NULL,
    explanation text,
    source_type character varying(30) DEFAULT 'MANUAL'::character varying NOT NULL,
    version_number integer DEFAULT 1 NOT NULL,
    previous_question_id uuid,
    status character varying(30) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_by uuid,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    question_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    response_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    instructions text,
    time_limit_seconds integer,
    allow_partial_marks boolean DEFAULT false NOT NULL,
    allow_hints boolean DEFAULT false NOT NULL,
    shuffle_items boolean DEFAULT false NOT NULL,
    CONSTRAINT questions_default_marks_check CHECK ((default_marks > (0)::numeric)),
    CONSTRAINT questions_difficulty_level_check CHECK (((difficulty_level)::text = ANY ((ARRAY['EASY'::character varying, 'MEDIUM'::character varying, 'HARD'::character varying])::text[]))),
    CONSTRAINT questions_source_type_check CHECK (((source_type)::text = ANY ((ARRAY['MANUAL'::character varying, 'AI_GENERATED'::character varying, 'IMPORTED'::character varying])::text[]))),
    CONSTRAINT questions_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'UNDER_REVIEW'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT questions_time_limit_seconds_check CHECK ((time_limit_seconds > 0)),
    CONSTRAINT questions_version_number_check CHECK ((version_number > 0))
);


--
-- TOC entry 290 (class 1259 OID 18379)
-- Name: student_answers; Type: TABLE; Schema: assessment; Owner: -
--

CREATE TABLE assessment.student_answers (
    student_answer_id uuid DEFAULT gen_random_uuid() NOT NULL,
    assessment_id uuid NOT NULL,
    attempt_id uuid NOT NULL,
    assessment_question_id uuid NOT NULL,
    answer_data jsonb,
    answer_text text,
    answer_asset_id uuid,
    answer_status character varying(30) DEFAULT 'UNANSWERED'::character varying NOT NULL,
    marked_for_review boolean DEFAULT false NOT NULL,
    time_spent_seconds integer DEFAULT 0 NOT NULL,
    answered_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    hints_used integer DEFAULT 0 NOT NULL,
    interaction_count integer DEFAULT 0 NOT NULL,
    incorrect_moves integer DEFAULT 0 NOT NULL,
    response_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT student_answers_answer_status_check CHECK (((answer_status)::text = ANY ((ARRAY['UNANSWERED'::character varying, 'ANSWERED'::character varying, 'SKIPPED'::character varying])::text[]))),
    CONSTRAINT student_answers_check CHECK ((((answer_status)::text <> 'ANSWERED'::text) OR ((answer_data IS NOT NULL) OR (answer_text IS NOT NULL) OR (answer_asset_id IS NOT NULL)))),
    CONSTRAINT student_answers_hints_used_check CHECK ((hints_used >= 0)),
    CONSTRAINT student_answers_incorrect_moves_check CHECK ((incorrect_moves >= 0)),
    CONSTRAINT student_answers_interaction_count_check CHECK ((interaction_count >= 0)),
    CONSTRAINT student_answers_time_spent_seconds_check CHECK ((time_spent_seconds >= 0))
);


--
-- TOC entry 411 (class 1259 OID 22284)
-- Name: v_live_question_frequency; Type: VIEW; Schema: assessment; Owner: -
--

CREATE VIEW assessment.v_live_question_frequency WITH (security_invoker='true') AS
 WITH paper_totals AS (
         SELECT previous_year_papers.tenant_id,
            previous_year_papers.class_subject_id,
            previous_year_papers.language_code,
            (count(DISTINCT previous_year_papers.paper_id))::integer AS total_papers_analyzed
           FROM assessment.previous_year_papers
          WHERE (((previous_year_papers.processing_status)::text = 'APPROVED'::text) AND (previous_year_papers.is_official = true) AND ((previous_year_papers.examination_type)::text = ANY ((ARRAY['PUBLIC_EXAM'::character varying, 'BOARD_EXAM'::character varying])::text[])))
          GROUP BY previous_year_papers.tenant_id, previous_year_papers.class_subject_id, previous_year_papers.language_code
        ), occurrences AS (
         SELECT g_1.similarity_group_id,
            (count(DISTINCT q.previous_question_id))::integer AS total_occurrences,
            (count(DISTINCT p.paper_id))::integer AS distinct_paper_count,
            (count(DISTINCT p.examination_year))::integer AS distinct_year_count,
            array_agg(DISTINCT p.examination_year ORDER BY p.examination_year) AS appearance_years,
            min(p.examination_year) AS first_appeared_year,
            max(p.examination_year) AS last_appeared_year,
            round(avg(q.marks), 2) AS average_marks
           FROM (((assessment.question_similarity_groups g_1
             JOIN assessment.question_similarity_members m ON ((m.similarity_group_id = g_1.similarity_group_id)))
             JOIN assessment.previous_year_questions q ON ((q.previous_question_id = m.previous_question_id)))
             JOIN assessment.previous_year_papers p ON ((p.paper_id = q.paper_id)))
          WHERE (((g_1.group_status)::text = 'APPROVED'::text) AND ((m.match_status)::text = 'VERIFIED'::text) AND ((q.review_status)::text = 'APPROVED'::text) AND ((p.processing_status)::text = 'APPROVED'::text) AND (p.is_official = true) AND ((p.examination_type)::text = ANY ((ARRAY['PUBLIC_EXAM'::character varying, 'BOARD_EXAM'::character varying])::text[])) AND (p.tenant_id = g_1.tenant_id) AND (p.class_subject_id = g_1.class_subject_id) AND ((p.language_code)::text = (g_1.language_code)::text))
          GROUP BY g_1.similarity_group_id
        )
 SELECT g.similarity_group_id,
    g.tenant_id,
    g.class_subject_id,
    g.group_title,
    g.canonical_question,
    g.similarity_type,
    g.language_code,
    COALESCE(o.total_occurrences, 0) AS total_occurrences,
    COALESCE(o.distinct_paper_count, 0) AS distinct_paper_count,
    COALESCE(o.distinct_year_count, 0) AS distinct_year_count,
    COALESCE(t.total_papers_analyzed, 0) AS total_papers_analyzed,
    COALESCE(o.appearance_years, ARRAY[]::smallint[]) AS appearance_years,
    o.first_appeared_year,
    o.last_appeared_year,
    o.average_marks,
        CASE
            WHEN (COALESCE(t.total_papers_analyzed, 0) > 0) THEN round((((COALESCE(o.distinct_paper_count, 0))::numeric * 100.0) / (t.total_papers_analyzed)::numeric), 2)
            ELSE (0)::numeric
        END AS frequency_percentage
   FROM ((assessment.question_similarity_groups g
     LEFT JOIN occurrences o ON ((o.similarity_group_id = g.similarity_group_id)))
     LEFT JOIN paper_totals t ON (((t.tenant_id = g.tenant_id) AND (t.class_subject_id = g.class_subject_id) AND ((t.language_code)::text = (g.language_code)::text))))
  WHERE ((g.group_status)::text = 'APPROVED'::text);


--
-- TOC entry 415 (class 1259 OID 22312)
-- Name: v_frequently_asked_questions; Type: VIEW; Schema: assessment; Owner: -
--

CREATE VIEW assessment.v_frequently_asked_questions WITH (security_invoker='true') AS
 SELECT f.similarity_group_id,
    f.tenant_id,
    b.board_code,
    b.board_name,
    c.class_number,
    s.subject_name,
    f.class_subject_id,
    f.group_title,
    f.canonical_question,
    f.similarity_type,
    f.language_code,
    f.total_occurrences,
    f.distinct_paper_count,
    f.distinct_year_count,
    f.total_papers_analyzed,
    f.appearance_years,
    f.first_appeared_year,
    f.last_appeared_year,
    f.frequency_percentage,
    f.average_marks,
    assessment.get_question_importance(f.frequency_percentage) AS importance_level
   FROM (((((assessment.v_live_question_frequency f
     JOIN academic.class_subjects cs ON ((cs.class_subject_id = f.class_subject_id)))
     JOIN academic.classes c ON ((c.class_id = cs.class_id)))
     JOIN academic.subjects s ON ((s.subject_id = cs.subject_id)))
     JOIN academic.board_versions bv ON ((bv.board_version_id = cs.board_version_id)))
     JOIN academic.boards b ON ((b.board_id = bv.board_id)))
  WHERE ((f.distinct_year_count >= 2) AND ((f.similarity_type)::text = ANY ((ARRAY['EXACT_MATCH'::character varying, 'NEAR_DUPLICATE'::character varying, 'SEMANTIC_MATCH'::character varying])::text[])));


--
-- TOC entry 302 (class 1259 OID 18870)
-- Name: assignment_attachments; Type: TABLE; Schema: assignment; Owner: -
--

CREATE TABLE assignment.assignment_attachments (
    attachment_id uuid DEFAULT gen_random_uuid() NOT NULL,
    assignment_id uuid NOT NULL,
    asset_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 308 (class 1259 OID 19018)
-- Name: assignment_extensions; Type: TABLE; Schema: assignment; Owner: -
--

CREATE TABLE assignment.assignment_extensions (
    extension_id uuid DEFAULT gen_random_uuid() NOT NULL,
    assignment_id uuid NOT NULL,
    enrolment_id uuid NOT NULL,
    extended_due_date timestamp with time zone NOT NULL,
    approved_by uuid NOT NULL,
    reason text NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 306 (class 1259 OID 18973)
-- Name: assignment_rubrics; Type: TABLE; Schema: assignment; Owner: -
--

CREATE TABLE assignment.assignment_rubrics (
    rubric_id uuid DEFAULT gen_random_uuid() NOT NULL,
    assignment_id uuid NOT NULL,
    criterion_name character varying(200) NOT NULL,
    description text,
    maximum_marks numeric(10,2) NOT NULL,
    display_order integer DEFAULT 1,
    CONSTRAINT assignment_rubrics_display_order_check CHECK ((display_order > 0)),
    CONSTRAINT assignment_rubrics_maximum_marks_check CHECK ((maximum_marks > (0)::numeric))
);


--
-- TOC entry 301 (class 1259 OID 18818)
-- Name: assignments; Type: TABLE; Schema: assignment; Owner: -
--

CREATE TABLE assignment.assignments (
    assignment_id uuid DEFAULT gen_random_uuid() NOT NULL,
    school_id uuid NOT NULL,
    section_id uuid NOT NULL,
    class_subject_id uuid NOT NULL,
    chapter_id uuid,
    created_by uuid NOT NULL,
    assignment_title character varying(250) NOT NULL,
    instructions text,
    assignment_type character varying(30) NOT NULL,
    total_marks numeric(10,2) DEFAULT 100 NOT NULL,
    available_from timestamp with time zone,
    due_date timestamp with time zone NOT NULL,
    allow_late_submission boolean DEFAULT false,
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT assignments_assignment_type_check CHECK (((assignment_type)::text = ANY ((ARRAY['HOMEWORK'::character varying, 'PROJECT'::character varying, 'PRACTICAL'::character varying, 'WORKSHEET'::character varying, 'CASE_STUDY'::character varying])::text[]))),
    CONSTRAINT assignments_check CHECK (((available_from IS NULL) OR (due_date > available_from))),
    CONSTRAINT assignments_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'PUBLISHED'::character varying, 'CLOSED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT assignments_total_marks_check CHECK ((total_marks > (0)::numeric))
);


--
-- TOC entry 307 (class 1259 OID 18993)
-- Name: rubric_scores; Type: TABLE; Schema: assignment; Owner: -
--

CREATE TABLE assignment.rubric_scores (
    rubric_score_id uuid DEFAULT gen_random_uuid() NOT NULL,
    rubric_id uuid NOT NULL,
    submission_id uuid NOT NULL,
    awarded_marks numeric(10,2) NOT NULL,
    feedback text,
    CONSTRAINT rubric_scores_awarded_marks_check CHECK ((awarded_marks >= (0)::numeric))
);


--
-- TOC entry 304 (class 1259 OID 18922)
-- Name: submission_attachments; Type: TABLE; Schema: assignment; Owner: -
--

CREATE TABLE assignment.submission_attachments (
    submission_attachment_id uuid DEFAULT gen_random_uuid() NOT NULL,
    submission_id uuid NOT NULL,
    asset_id uuid NOT NULL,
    uploaded_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 312 (class 1259 OID 19149)
-- Name: attendance_corrections; Type: TABLE; Schema: attendance; Owner: -
--

CREATE TABLE attendance.attendance_corrections (
    correction_id uuid DEFAULT gen_random_uuid() NOT NULL,
    attendance_record_id uuid NOT NULL,
    previous_status character varying(20) NOT NULL,
    corrected_status character varying(20) NOT NULL,
    corrected_by uuid NOT NULL,
    reason text NOT NULL,
    corrected_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 311 (class 1259 OID 19115)
-- Name: leave_requests; Type: TABLE; Schema: attendance; Owner: -
--

CREATE TABLE attendance.leave_requests (
    leave_request_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    leave_type character varying(30) NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    reason text NOT NULL,
    status character varying(20) DEFAULT 'PENDING'::character varying,
    approved_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT leave_requests_check CHECK ((end_date >= start_date)),
    CONSTRAINT leave_requests_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'CANCELLED'::character varying])::text[])))
);


--
-- TOC entry 313 (class 1259 OID 19174)
-- Name: school_holidays; Type: TABLE; Schema: attendance; Owner: -
--

CREATE TABLE attendance.school_holidays (
    holiday_id uuid DEFAULT gen_random_uuid() NOT NULL,
    school_id uuid NOT NULL,
    holiday_name character varying(200) NOT NULL,
    holiday_date date NOT NULL,
    description text
);


--
-- TOC entry 366 (class 1259 OID 20380)
-- Name: activity_logs; Type: TABLE; Schema: audit; Owner: -
--

CREATE TABLE audit.activity_logs (
    activity_log_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    user_id uuid,
    action_type character varying(100) NOT NULL,
    entity_type character varying(100),
    entity_id uuid,
    description text,
    metadata jsonb DEFAULT '{}'::jsonb,
    ip_address inet,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 370 (class 1259 OID 20451)
-- Name: data_access_logs; Type: TABLE; Schema: audit; Owner: -
--

CREATE TABLE audit.data_access_logs (
    access_log_id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    resource_type character varying(100) NOT NULL,
    resource_id uuid,
    access_type character varying(20) NOT NULL,
    access_status character varying(20) NOT NULL,
    accessed_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT data_access_logs_access_status_check CHECK (((access_status)::text = ANY ((ARRAY['ALLOWED'::character varying, 'DENIED'::character varying])::text[])))
);


--
-- TOC entry 367 (class 1259 OID 20402)
-- Name: database_change_logs; Type: TABLE; Schema: audit; Owner: -
--

CREATE TABLE audit.database_change_logs (
    change_log_id uuid DEFAULT gen_random_uuid() NOT NULL,
    schema_name character varying(100) NOT NULL,
    table_name character varying(100) NOT NULL,
    operation character varying(10) NOT NULL,
    old_data jsonb,
    new_data jsonb,
    database_user character varying(150),
    changed_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT database_change_logs_operation_check CHECK (((operation)::text = ANY ((ARRAY['INSERT'::character varying, 'UPDATE'::character varying, 'DELETE'::character varying])::text[])))
);


--
-- TOC entry 368 (class 1259 OID 20416)
-- Name: login_attempts; Type: TABLE; Schema: audit; Owner: -
--

CREATE TABLE audit.login_attempts (
    login_attempt_id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    login_identifier character varying(250),
    ip_address inet,
    user_agent text,
    login_status character varying(20) NOT NULL,
    failure_reason text,
    attempted_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT login_attempts_login_status_check CHECK (((login_status)::text = ANY ((ARRAY['SUCCESS'::character varying, 'FAILED'::character varying, 'BLOCKED'::character varying])::text[])))
);


--
-- TOC entry 369 (class 1259 OID 20433)
-- Name: security_events; Type: TABLE; Schema: audit; Owner: -
--

CREATE TABLE audit.security_events (
    security_event_id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    event_type character varying(100) NOT NULL,
    severity character varying(20) NOT NULL,
    event_description text,
    event_data jsonb,
    ip_address inet,
    detected_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    resolved_at timestamp with time zone,
    CONSTRAINT security_events_severity_check CHECK (((severity)::text = ANY ((ARRAY['LOW'::character varying, 'MEDIUM'::character varying, 'HIGH'::character varying, 'CRITICAL'::character varying])::text[])))
);


--
-- TOC entry 371 (class 1259 OID 20468)
-- Name: system_error_logs; Type: TABLE; Schema: audit; Owner: -
--

CREATE TABLE audit.system_error_logs (
    error_log_id uuid DEFAULT gen_random_uuid() NOT NULL,
    module_name character varying(100),
    error_code character varying(100),
    error_message text NOT NULL,
    error_metadata jsonb,
    occurred_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 351 (class 1259 OID 20139)
-- Name: invoice_items; Type: TABLE; Schema: billing; Owner: -
--

CREATE TABLE billing.invoice_items (
    invoice_item_id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    item_description text NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    unit_price numeric(12,2) NOT NULL,
    line_total numeric(14,2) GENERATED ALWAYS AS (((quantity)::numeric * unit_price)) STORED,
    CONSTRAINT invoice_items_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT invoice_items_unit_price_check CHECK ((unit_price >= (0)::numeric))
);


--
-- TOC entry 350 (class 1259 OID 20101)
-- Name: invoices; Type: TABLE; Schema: billing; Owner: -
--

CREATE TABLE billing.invoices (
    invoice_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    subscription_id uuid,
    invoice_number character varying(100) NOT NULL,
    invoice_date date DEFAULT CURRENT_DATE NOT NULL,
    due_date date,
    subtotal numeric(12,2) DEFAULT 0 NOT NULL,
    tax_amount numeric(12,2) DEFAULT 0 NOT NULL,
    discount_amount numeric(12,2) DEFAULT 0 NOT NULL,
    total_amount numeric(12,2) GENERATED ALWAYS AS (((subtotal + tax_amount) - discount_amount)) STORED,
    currency_code character(3) DEFAULT 'INR'::bpchar,
    invoice_status character varying(20) DEFAULT 'DRAFT'::character varying,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT invoices_check CHECK ((discount_amount <= (subtotal + tax_amount))),
    CONSTRAINT invoices_discount_amount_check CHECK ((discount_amount >= (0)::numeric)),
    CONSTRAINT invoices_invoice_status_check CHECK (((invoice_status)::text = ANY ((ARRAY['DRAFT'::character varying, 'ISSUED'::character varying, 'PARTIALLY_PAID'::character varying, 'PAID'::character varying, 'OVERDUE'::character varying, 'CANCELLED'::character varying])::text[]))),
    CONSTRAINT invoices_subtotal_check CHECK ((subtotal >= (0)::numeric)),
    CONSTRAINT invoices_tax_amount_check CHECK ((tax_amount >= (0)::numeric))
);


--
-- TOC entry 355 (class 1259 OID 20223)
-- Name: payment_webhook_events; Type: TABLE; Schema: billing; Owner: -
--

CREATE TABLE billing.payment_webhook_events (
    webhook_event_id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider_name character varying(100) NOT NULL,
    provider_event_id character varying(250) NOT NULL,
    event_type character varying(100) NOT NULL,
    event_payload jsonb NOT NULL,
    processing_status character varying(20) DEFAULT 'PENDING'::character varying,
    received_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    processed_at timestamp with time zone
);


--
-- TOC entry 352 (class 1259 OID 20161)
-- Name: payments; Type: TABLE; Schema: billing; Owner: -
--

CREATE TABLE billing.payments (
    payment_id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    payment_amount numeric(12,2) NOT NULL,
    currency_code character(3) DEFAULT 'INR'::bpchar,
    payment_method character varying(30),
    payment_provider character varying(100),
    transaction_reference character varying(250),
    payment_status character varying(20) DEFAULT 'PENDING'::character varying,
    paid_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT payments_payment_amount_check CHECK ((payment_amount > (0)::numeric)),
    CONSTRAINT payments_payment_status_check CHECK (((payment_status)::text = ANY ((ARRAY['PENDING'::character varying, 'SUCCESS'::character varying, 'FAILED'::character varying, 'CANCELLED'::character varying, 'REFUNDED'::character varying])::text[])))
);


--
-- TOC entry 348 (class 1259 OID 20055)
-- Name: plan_features; Type: TABLE; Schema: billing; Owner: -
--

CREATE TABLE billing.plan_features (
    plan_feature_id uuid DEFAULT gen_random_uuid() NOT NULL,
    plan_id uuid NOT NULL,
    feature_code character varying(100) NOT NULL,
    feature_name character varying(150),
    feature_limit bigint,
    is_enabled boolean DEFAULT true,
    CONSTRAINT plan_features_feature_limit_check CHECK ((feature_limit >= 0))
);


--
-- TOC entry 353 (class 1259 OID 20182)
-- Name: refunds; Type: TABLE; Schema: billing; Owner: -
--

CREATE TABLE billing.refunds (
    refund_id uuid DEFAULT gen_random_uuid() NOT NULL,
    payment_id uuid NOT NULL,
    refund_amount numeric(12,2) NOT NULL,
    refund_reason text NOT NULL,
    provider_reference character varying(250),
    refund_status character varying(20) DEFAULT 'PENDING'::character varying,
    processed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT refunds_refund_amount_check CHECK ((refund_amount > (0)::numeric)),
    CONSTRAINT refunds_refund_status_check CHECK (((refund_status)::text = ANY ((ARRAY['PENDING'::character varying, 'COMPLETED'::character varying, 'FAILED'::character varying, 'REJECTED'::character varying])::text[])))
);


--
-- TOC entry 347 (class 1259 OID 20034)
-- Name: subscription_plans; Type: TABLE; Schema: billing; Owner: -
--

CREATE TABLE billing.subscription_plans (
    plan_id uuid DEFAULT gen_random_uuid() NOT NULL,
    plan_code character varying(50) NOT NULL,
    plan_name character varying(150) NOT NULL,
    description text,
    price numeric(12,2) NOT NULL,
    currency_code character(3) DEFAULT 'INR'::bpchar,
    billing_cycle character varying(20) NOT NULL,
    maximum_students integer,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT subscription_plans_billing_cycle_check CHECK (((billing_cycle)::text = ANY ((ARRAY['MONTHLY'::character varying, 'QUARTERLY'::character varying, 'YEARLY'::character varying, 'ONE_TIME'::character varying])::text[]))),
    CONSTRAINT subscription_plans_maximum_students_check CHECK ((maximum_students > 0)),
    CONSTRAINT subscription_plans_price_check CHECK ((price >= (0)::numeric))
);


--
-- TOC entry 349 (class 1259 OID 20073)
-- Name: subscriptions; Type: TABLE; Schema: billing; Owner: -
--

CREATE TABLE billing.subscriptions (
    subscription_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    plan_id uuid NOT NULL,
    start_date date NOT NULL,
    end_date date,
    agreed_price numeric(12,2) NOT NULL,
    currency_code character(3) DEFAULT 'INR'::bpchar,
    auto_renew boolean DEFAULT false,
    subscription_status character varying(20) DEFAULT 'ACTIVE'::character varying,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT subscriptions_agreed_price_check CHECK ((agreed_price >= (0)::numeric)),
    CONSTRAINT subscriptions_check CHECK (((end_date IS NULL) OR (end_date >= start_date))),
    CONSTRAINT subscriptions_subscription_status_check CHECK (((subscription_status)::text = ANY ((ARRAY['TRIAL'::character varying, 'ACTIVE'::character varying, 'EXPIRED'::character varying, 'SUSPENDED'::character varying, 'CANCELLED'::character varying])::text[])))
);


--
-- TOC entry 354 (class 1259 OID 20203)
-- Name: usage_records; Type: TABLE; Schema: billing; Owner: -
--

CREATE TABLE billing.usage_records (
    usage_record_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    feature_code character varying(100) NOT NULL,
    usage_quantity bigint NOT NULL,
    usage_date date DEFAULT CURRENT_DATE NOT NULL,
    CONSTRAINT usage_records_usage_quantity_check CHECK ((usage_quantity >= 0))
);


--
-- TOC entry 323 (class 1259 OID 19450)
-- Name: announcement_targets; Type: TABLE; Schema: communication; Owner: -
--

CREATE TABLE communication.announcement_targets (
    target_id uuid DEFAULT gen_random_uuid() NOT NULL,
    announcement_id uuid NOT NULL,
    role_id uuid,
    section_id uuid,
    user_id uuid,
    CONSTRAINT announcement_targets_check CHECK (((role_id IS NOT NULL) OR (section_id IS NOT NULL) OR (user_id IS NOT NULL)))
);


--
-- TOC entry 322 (class 1259 OID 19424)
-- Name: announcements; Type: TABLE; Schema: communication; Owner: -
--

CREATE TABLE communication.announcements (
    announcement_id uuid DEFAULT gen_random_uuid() NOT NULL,
    school_id uuid,
    created_by uuid NOT NULL,
    title character varying(250) NOT NULL,
    message text NOT NULL,
    priority character varying(20) DEFAULT 'NORMAL'::character varying,
    publish_at timestamp with time zone,
    expires_at timestamp with time zone,
    status character varying(20) DEFAULT 'DRAFT'::character varying,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT announcements_priority_check CHECK (((priority)::text = ANY ((ARRAY['LOW'::character varying, 'NORMAL'::character varying, 'HIGH'::character varying, 'URGENT'::character varying])::text[])))
);


--
-- TOC entry 327 (class 1259 OID 19540)
-- Name: conversation_members; Type: TABLE; Schema: communication; Owner: -
--

CREATE TABLE communication.conversation_members (
    member_id uuid DEFAULT gen_random_uuid() NOT NULL,
    conversation_id uuid NOT NULL,
    user_id uuid NOT NULL,
    joined_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    left_at timestamp with time zone
);


--
-- TOC entry 326 (class 1259 OID 19519)
-- Name: conversations; Type: TABLE; Schema: communication; Owner: -
--

CREATE TABLE communication.conversations (
    conversation_id uuid DEFAULT gen_random_uuid() NOT NULL,
    school_id uuid,
    conversation_type character varying(20) NOT NULL,
    conversation_title character varying(200),
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT conversations_conversation_type_check CHECK (((conversation_type)::text = ANY ((ARRAY['DIRECT'::character varying, 'GROUP'::character varying, 'SUPPORT'::character varying])::text[])))
);


--
-- TOC entry 329 (class 1259 OID 19586)
-- Name: message_receipts; Type: TABLE; Schema: communication; Owner: -
--

CREATE TABLE communication.message_receipts (
    receipt_id uuid DEFAULT gen_random_uuid() NOT NULL,
    message_id uuid NOT NULL,
    user_id uuid NOT NULL,
    delivered_at timestamp with time zone,
    read_at timestamp with time zone
);


--
-- TOC entry 328 (class 1259 OID 19562)
-- Name: messages; Type: TABLE; Schema: communication; Owner: -
--

CREATE TABLE communication.messages (
    message_id uuid DEFAULT gen_random_uuid() NOT NULL,
    conversation_id uuid NOT NULL,
    sender_id uuid NOT NULL,
    message_text text,
    asset_id uuid,
    sent_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    edited_at timestamp with time zone,
    is_deleted boolean DEFAULT false,
    CONSTRAINT messages_check CHECK (((message_text IS NOT NULL) OR (asset_id IS NOT NULL)))
);


--
-- TOC entry 330 (class 1259 OID 19607)
-- Name: notification_deliveries; Type: TABLE; Schema: communication; Owner: -
--

CREATE TABLE communication.notification_deliveries (
    delivery_id uuid DEFAULT gen_random_uuid() NOT NULL,
    notification_id uuid NOT NULL,
    channel character varying(20) NOT NULL,
    delivery_status character varying(20) DEFAULT 'PENDING'::character varying,
    provider_reference character varying(250),
    error_message text,
    delivered_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT notification_deliveries_channel_check CHECK (((channel)::text = ANY ((ARRAY['EMAIL'::character varying, 'SMS'::character varying, 'PUSH'::character varying, 'IN_APP'::character varying])::text[]))),
    CONSTRAINT notification_deliveries_delivery_status_check CHECK (((delivery_status)::text = ANY ((ARRAY['PENDING'::character varying, 'SENT'::character varying, 'DELIVERED'::character varying, 'FAILED'::character varying])::text[])))
);


--
-- TOC entry 325 (class 1259 OID 19499)
-- Name: notification_preferences; Type: TABLE; Schema: communication; Owner: -
--

CREATE TABLE communication.notification_preferences (
    preference_id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    email_enabled boolean DEFAULT true,
    sms_enabled boolean DEFAULT false,
    push_enabled boolean DEFAULT true,
    in_app_enabled boolean DEFAULT true,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 324 (class 1259 OID 19479)
-- Name: notifications; Type: TABLE; Schema: communication; Owner: -
--

CREATE TABLE communication.notifications (
    notification_id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    notification_type character varying(50) NOT NULL,
    title character varying(250) NOT NULL,
    message text NOT NULL,
    reference_type character varying(50),
    reference_id uuid,
    is_read boolean DEFAULT false,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 332 (class 1259 OID 19653)
-- Name: support_ticket_replies; Type: TABLE; Schema: communication; Owner: -
--

CREATE TABLE communication.support_ticket_replies (
    reply_id uuid DEFAULT gen_random_uuid() NOT NULL,
    ticket_id uuid NOT NULL,
    replied_by uuid NOT NULL,
    reply_text text NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 331 (class 1259 OID 19627)
-- Name: support_tickets; Type: TABLE; Schema: communication; Owner: -
--

CREATE TABLE communication.support_tickets (
    ticket_id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_by uuid NOT NULL,
    assigned_to uuid,
    subject character varying(250) NOT NULL,
    description text NOT NULL,
    priority character varying(20) DEFAULT 'NORMAL'::character varying,
    status character varying(20) DEFAULT 'OPEN'::character varying,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    resolved_at timestamp with time zone,
    CONSTRAINT support_tickets_status_check CHECK (((status)::text = ANY ((ARRAY['OPEN'::character varying, 'IN_PROGRESS'::character varying, 'RESOLVED'::character varying, 'CLOSED'::character varying])::text[])))
);


--
-- TOC entry 375 (class 1259 OID 20671)
-- Name: adventure_checkpoints; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.adventure_checkpoints (
    checkpoint_id uuid DEFAULT gen_random_uuid() NOT NULL,
    path_id uuid NOT NULL,
    topic_id uuid,
    assessment_id uuid NOT NULL,
    checkpoint_name character varying(150) NOT NULL,
    checkpoint_type character varying(30) NOT NULL,
    checkpoint_order integer NOT NULL,
    position_x numeric(8,3),
    position_y numeric(8,3),
    visual_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT adventure_checkpoints_check CHECK (((((checkpoint_type)::text = 'TOPIC_QUIZ'::text) AND (topic_id IS NOT NULL)) OR (((checkpoint_type)::text = 'UNIT_ASSESSMENT'::text) AND (topic_id IS NULL)))),
    CONSTRAINT adventure_checkpoints_checkpoint_order_check CHECK ((checkpoint_order > 0)),
    CONSTRAINT adventure_checkpoints_checkpoint_type_check CHECK (((checkpoint_type)::text = ANY ((ARRAY['TOPIC_QUIZ'::character varying, 'UNIT_ASSESSMENT'::character varying])::text[])))
);


--
-- TOC entry 373 (class 1259 OID 20609)
-- Name: adventure_maps; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.adventure_maps (
    map_id uuid DEFAULT gen_random_uuid() NOT NULL,
    adventure_id uuid NOT NULL,
    map_name character varying(150) NOT NULL,
    background_asset_id uuid,
    map_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    map_version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT adventure_maps_map_version_check CHECK ((map_version > 0))
);


--
-- TOC entry 374 (class 1259 OID 20639)
-- Name: adventure_paths; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.adventure_paths (
    path_id uuid DEFAULT gen_random_uuid() NOT NULL,
    adventure_id uuid NOT NULL,
    unit_id uuid NOT NULL,
    path_name character varying(150) NOT NULL,
    path_order integer NOT NULL,
    path_description text,
    visual_configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT adventure_paths_path_order_check CHECK ((path_order > 0))
);


--
-- TOC entry 372 (class 1259 OID 20573)
-- Name: adventures; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.adventures (
    adventure_id uuid DEFAULT gen_random_uuid() NOT NULL,
    syllabus_version_id uuid NOT NULL,
    adventure_name character varying(200) NOT NULL,
    adventure_description text,
    theme_code character varying(50) DEFAULT 'VOLCANO'::character varying NOT NULL,
    topic_pass_percentage numeric(5,2) DEFAULT 70 NOT NULL,
    unit_pass_percentage numeric(5,2) DEFAULT 70 NOT NULL,
    final_pass_percentage numeric(5,2) DEFAULT 70 NOT NULL,
    strict_threshold boolean DEFAULT true NOT NULL,
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT adventures_final_pass_percentage_check CHECK (((final_pass_percentage >= (0)::numeric) AND (final_pass_percentage < (100)::numeric))),
    CONSTRAINT adventures_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT adventures_topic_pass_percentage_check CHECK (((topic_pass_percentage >= (0)::numeric) AND (topic_pass_percentage < (100)::numeric))),
    CONSTRAINT adventures_unit_pass_percentage_check CHECK (((unit_pass_percentage >= (0)::numeric) AND (unit_pass_percentage < (100)::numeric)))
);


--
-- TOC entry 381 (class 1259 OID 20869)
-- Name: badges; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.badges (
    badge_id uuid DEFAULT gen_random_uuid() NOT NULL,
    adventure_id uuid NOT NULL,
    badge_code character varying(100) NOT NULL,
    badge_name character varying(150) NOT NULL,
    badge_description text,
    badge_type character varying(30) DEFAULT 'COURSE_COMPLETION'::character varying NOT NULL,
    badge_asset_id uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT badges_badge_type_check CHECK (((badge_type)::text = ANY ((ARRAY['COURSE_COMPLETION'::character varying, 'UNIT_MASTERY'::character varying, 'SPECIAL_ACHIEVEMENT'::character varying])::text[])))
);


--
-- TOC entry 383 (class 1259 OID 20927)
-- Name: student_adventure_progress; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.student_adventure_progress (
    adventure_progress_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    adventure_id uuid NOT NULL,
    adventure_status character varying(30) DEFAULT 'NOT_STARTED'::character varying NOT NULL,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    last_accessed_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT student_adventure_progress_adventure_status_check CHECK (((adventure_status)::text = ANY ((ARRAY['NOT_STARTED'::character varying, 'IN_PROGRESS'::character varying, 'FINAL_GATE_UNLOCKED'::character varying, 'COMPLETED'::character varying])::text[]))),
    CONSTRAINT student_adventure_progress_check CHECK ((((adventure_status)::text <> 'COMPLETED'::text) OR (completed_at IS NOT NULL)))
);


--
-- TOC entry 382 (class 1259 OID 20898)
-- Name: student_badges; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.student_badges (
    student_badge_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    badge_id uuid NOT NULL,
    earned_result_id uuid NOT NULL,
    awarded_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- TOC entry 376 (class 1259 OID 20713)
-- Name: student_checkpoint_progress; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.student_checkpoint_progress (
    checkpoint_progress_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    checkpoint_id uuid NOT NULL,
    progress_status character varying(30) DEFAULT 'LOCKED'::character varying NOT NULL,
    best_percentage numeric(12,6) DEFAULT 0 NOT NULL,
    attempts_count integer DEFAULT 0 NOT NULL,
    successful_result_id uuid,
    unlocked_at timestamp with time zone,
    completed_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT student_checkpoint_progress_attempts_count_check CHECK ((attempts_count >= 0)),
    CONSTRAINT student_checkpoint_progress_best_percentage_check CHECK (((best_percentage >= (0)::numeric) AND (best_percentage <= (100)::numeric))),
    CONSTRAINT student_checkpoint_progress_check CHECK ((((progress_status)::text <> 'COMPLETED'::text) OR ((successful_result_id IS NOT NULL) AND (completed_at IS NOT NULL)))),
    CONSTRAINT student_checkpoint_progress_progress_status_check CHECK (((progress_status)::text = ANY ((ARRAY['LOCKED'::character varying, 'UNLOCKED'::character varying, 'IN_PROGRESS'::character varying, 'REVISION_REQUIRED'::character varying, 'COMPLETED'::character varying])::text[])))
);


--
-- TOC entry 378 (class 1259 OID 20776)
-- Name: student_collected_keys; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.student_collected_keys (
    collected_key_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    key_id uuid NOT NULL,
    earned_result_id uuid NOT NULL,
    collected_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- TOC entry 380 (class 1259 OID 20839)
-- Name: student_gate_access; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.student_gate_access (
    gate_access_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    gate_id uuid NOT NULL,
    access_status character varying(20) DEFAULT 'LOCKED'::character varying NOT NULL,
    unlocked_at timestamp with time zone,
    completed_at timestamp with time zone,
    successful_result_id uuid,
    CONSTRAINT student_gate_access_access_status_check CHECK (((access_status)::text = ANY ((ARRAY['LOCKED'::character varying, 'UNLOCKED'::character varying, 'COMPLETED'::character varying])::text[]))),
    CONSTRAINT student_gate_access_check CHECK ((((access_status)::text <> 'COMPLETED'::text) OR ((successful_result_id IS NOT NULL) AND (completed_at IS NOT NULL))))
);


--
-- TOC entry 379 (class 1259 OID 20805)
-- Name: treasure_gates; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.treasure_gates (
    gate_id uuid DEFAULT gen_random_uuid() NOT NULL,
    adventure_id uuid NOT NULL,
    final_assessment_id uuid NOT NULL,
    gate_name character varying(150) DEFAULT 'Final Treasure Gate'::character varying NOT NULL,
    gate_description text,
    gate_asset_id uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- TOC entry 377 (class 1259 OID 20751)
-- Name: unit_keys; Type: TABLE; Schema: gamification; Owner: -
--

CREATE TABLE gamification.unit_keys (
    key_id uuid DEFAULT gen_random_uuid() NOT NULL,
    path_id uuid NOT NULL,
    key_name character varying(150) NOT NULL,
    key_description text,
    key_colour character varying(30),
    key_asset_id uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- TOC entry 384 (class 1259 OID 20963)
-- Name: v_student_key_collection; Type: VIEW; Schema: gamification; Owner: -
--

CREATE VIEW gamification.v_student_key_collection AS
 SELECT sap.enrolment_id,
    sap.adventure_id,
    a.adventure_name,
    count(DISTINCT p.path_id) AS total_units,
    count(DISTINCT k.key_id) AS configured_keys,
    count(DISTINCT sk.key_id) AS collected_keys,
    (count(DISTINCT p.path_id) - count(DISTINCT sk.key_id)) AS remaining_keys,
        CASE
            WHEN ((count(DISTINCT p.path_id) > 0) AND (count(DISTINCT p.path_id) = count(DISTINCT sk.key_id))) THEN true
            ELSE false
        END AS all_keys_collected
   FROM ((((gamification.student_adventure_progress sap
     JOIN gamification.adventures a ON ((a.adventure_id = sap.adventure_id)))
     LEFT JOIN gamification.adventure_paths p ON ((p.adventure_id = sap.adventure_id)))
     LEFT JOIN gamification.unit_keys k ON ((k.path_id = p.path_id)))
     LEFT JOIN gamification.student_collected_keys sk ON (((sk.key_id = k.key_id) AND (sk.enrolment_id = sap.enrolment_id))))
  GROUP BY sap.enrolment_id, sap.adventure_id, a.adventure_name;


--
-- TOC entry 385 (class 1259 OID 20981)
-- Name: v_student_adventure_dashboard; Type: VIEW; Schema: gamification; Owner: -
--

CREATE VIEW gamification.v_student_adventure_dashboard AS
 SELECT sap.enrolment_id,
    sap.adventure_id,
    a.adventure_name,
    a.theme_code,
    sap.adventure_status,
    kc.total_units,
    kc.collected_keys,
    kc.remaining_keys,
    kc.all_keys_collected,
    ( SELECT count(*) AS count
           FROM (gamification.adventure_checkpoints cp
             JOIN gamification.adventure_paths p ON ((p.path_id = cp.path_id)))
          WHERE (p.adventure_id = sap.adventure_id)) AS total_checkpoints,
    ( SELECT count(*) AS count
           FROM ((gamification.student_checkpoint_progress sp
             JOIN gamification.adventure_checkpoints cp ON ((cp.checkpoint_id = sp.checkpoint_id)))
             JOIN gamification.adventure_paths p ON ((p.path_id = cp.path_id)))
          WHERE ((p.adventure_id = sap.adventure_id) AND (sp.enrolment_id = sap.enrolment_id) AND ((sp.progress_status)::text = 'COMPLETED'::text))) AS completed_checkpoints,
    ga.access_status AS treasure_gate_status,
    (EXISTS ( SELECT 1
           FROM (gamification.student_badges sb
             JOIN gamification.badges b ON ((b.badge_id = sb.badge_id)))
          WHERE ((sb.enrolment_id = sap.enrolment_id) AND (b.adventure_id = sap.adventure_id) AND ((b.badge_type)::text = 'COURSE_COMPLETION'::text)))) AS treasure_badge_earned,
    sap.started_at,
    sap.completed_at
   FROM ((((gamification.student_adventure_progress sap
     JOIN gamification.adventures a ON ((a.adventure_id = sap.adventure_id)))
     JOIN gamification.v_student_key_collection kc ON (((kc.adventure_id = sap.adventure_id) AND (kc.enrolment_id = sap.enrolment_id))))
     LEFT JOIN gamification.treasure_gates tg ON ((tg.adventure_id = sap.adventure_id)))
     LEFT JOIN gamification.student_gate_access ga ON (((ga.gate_id = tg.gate_id) AND (ga.enrolment_id = sap.enrolment_id))));


--
-- TOC entry 242 (class 1259 OID 16776)
-- Name: permissions; Type: TABLE; Schema: identity; Owner: -
--

CREATE TABLE identity.permissions (
    permission_id uuid DEFAULT gen_random_uuid() NOT NULL,
    permission_code character varying(100) NOT NULL,
    description text
);


--
-- TOC entry 243 (class 1259 OID 16788)
-- Name: role_permissions; Type: TABLE; Schema: identity; Owner: -
--

CREATE TABLE identity.role_permissions (
    role_permission_id uuid DEFAULT gen_random_uuid() NOT NULL,
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL
);


--
-- TOC entry 241 (class 1259 OID 16763)
-- Name: roles; Type: TABLE; Schema: identity; Owner: -
--

CREATE TABLE identity.roles (
    role_id uuid DEFAULT gen_random_uuid() NOT NULL,
    role_name character varying(100) NOT NULL,
    description text,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 245 (class 1259 OID 16833)
-- Name: sessions; Type: TABLE; Schema: identity; Owner: -
--

CREATE TABLE identity.sessions (
    session_id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token_hash text NOT NULL,
    device_info text,
    ip_address inet,
    expires_at timestamp without time zone NOT NULL,
    revoked_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 239 (class 1259 OID 16723)
-- Name: tenants; Type: TABLE; Schema: identity; Owner: -
--

CREATE TABLE identity.tenants (
    tenant_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_name character varying(150) NOT NULL,
    tenant_code character varying(50) NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tenants_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying, 'SUSPENDED'::character varying])::text[])))
);


--
-- TOC entry 244 (class 1259 OID 16809)
-- Name: user_roles; Type: TABLE; Schema: identity; Owner: -
--

CREATE TABLE identity.user_roles (
    user_role_id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role_id uuid NOT NULL,
    scope_type character varying(30) DEFAULT 'TENANT'::character varying,
    scope_id uuid,
    assigned_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT user_roles_scope_type_check CHECK (((scope_type)::text = ANY ((ARRAY['GLOBAL'::character varying, 'TENANT'::character varying, 'SCHOOL'::character varying, 'CAMPUS'::character varying, 'CLASS'::character varying, 'SUBJECT'::character varying])::text[])))
);


--
-- TOC entry 240 (class 1259 OID 16737)
-- Name: users; Type: TABLE; Schema: identity; Owner: -
--

CREATE TABLE identity.users (
    user_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    first_name character varying(100) NOT NULL,
    last_name character varying(100),
    email character varying(255) NOT NULL,
    phone character varying(20),
    password_hash text NOT NULL,
    account_status character varying(20) DEFAULT 'ACTIVE'::character varying,
    email_verified boolean DEFAULT false,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT users_account_status_check CHECK (((account_status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying, 'BLOCKED'::character varying])::text[])))
);


--
-- TOC entry 276 (class 1259 OID 17848)
-- Name: bookmarks; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.bookmarks (
    bookmark_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    content_id uuid NOT NULL,
    bookmark_title character varying(200),
    description text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- TOC entry 264 (class 1259 OID 17415)
-- Name: content_assets; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.content_assets (
    asset_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    asset_name character varying(255) NOT NULL,
    asset_type character varying(30) NOT NULL,
    file_name character varying(255) NOT NULL,
    mime_type character varying(100),
    file_size_bytes bigint,
    storage_provider character varying(50) NOT NULL,
    storage_path text NOT NULL,
    checksum character varying(128),
    uploaded_by uuid,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT content_assets_asset_type_check CHECK (((asset_type)::text = ANY ((ARRAY['PDF'::character varying, 'IMAGE'::character varying, 'VIDEO'::character varying, 'AUDIO'::character varying, 'DOCUMENT'::character varying, 'PRESENTATION'::character varying, 'ANIMATION'::character varying, 'OTHER'::character varying])::text[]))),
    CONSTRAINT content_assets_file_size_bytes_check CHECK ((file_size_bytes >= 0)),
    CONSTRAINT content_assets_status_check CHECK (((status)::text = ANY ((ARRAY['PROCESSING'::character varying, 'ACTIVE'::character varying, 'FAILED'::character varying, 'ARCHIVED'::character varying])::text[])))
);


--
-- TOC entry 268 (class 1259 OID 17565)
-- Name: content_reviews; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.content_reviews (
    review_id uuid DEFAULT gen_random_uuid() NOT NULL,
    content_version_id uuid NOT NULL,
    reviewer_id uuid NOT NULL,
    review_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    accuracy_score numeric(5,2),
    quality_score numeric(5,2),
    review_comments text,
    requested_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    reviewed_at timestamp with time zone,
    CONSTRAINT content_reviews_accuracy_score_check CHECK (((accuracy_score >= (0)::numeric) AND (accuracy_score <= (100)::numeric))),
    CONSTRAINT content_reviews_check CHECK (((((review_status)::text = 'PENDING'::text) AND (reviewed_at IS NULL)) OR (((review_status)::text <> 'PENDING'::text) AND (reviewed_at IS NOT NULL)))),
    CONSTRAINT content_reviews_quality_score_check CHECK (((quality_score >= (0)::numeric) AND (quality_score <= (100)::numeric))),
    CONSTRAINT content_reviews_review_status_check CHECK (((review_status)::text = ANY ((ARRAY['PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'CHANGES_REQUESTED'::character varying])::text[])))
);


--
-- TOC entry 267 (class 1259 OID 17521)
-- Name: content_translations; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.content_translations (
    translation_id uuid DEFAULT gen_random_uuid() NOT NULL,
    content_version_id uuid NOT NULL,
    language_code character varying(15) NOT NULL,
    translated_title character varying(200),
    translated_body text,
    translated_asset_id uuid,
    translation_source character varying(20) DEFAULT 'MANUAL'::character varying NOT NULL,
    status character varying(30) DEFAULT 'DRAFT'::character varying NOT NULL,
    translated_by uuid,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT content_translations_check CHECK (((translated_title IS NOT NULL) OR (translated_body IS NOT NULL) OR (translated_asset_id IS NOT NULL))),
    CONSTRAINT content_translations_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'UNDER_REVIEW'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT content_translations_translation_source_check CHECK (((translation_source)::text = ANY ((ARRAY['MANUAL'::character varying, 'AI_GENERATED'::character varying])::text[])))
);


--
-- TOC entry 266 (class 1259 OID 17479)
-- Name: content_versions; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.content_versions (
    content_version_id uuid DEFAULT gen_random_uuid() NOT NULL,
    content_id uuid NOT NULL,
    version_number integer DEFAULT 1 NOT NULL,
    content_body text,
    asset_id uuid,
    external_url text,
    language_code character varying(15) DEFAULT 'en'::character varying NOT NULL,
    change_summary text,
    source_type character varying(20) DEFAULT 'MANUAL'::character varying NOT NULL,
    status character varying(30) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_by uuid,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT content_versions_check CHECK (((content_body IS NOT NULL) OR (asset_id IS NOT NULL) OR (external_url IS NOT NULL))),
    CONSTRAINT content_versions_source_type_check CHECK (((source_type)::text = ANY ((ARRAY['MANUAL'::character varying, 'AI_GENERATED'::character varying, 'IMPORTED'::character varying])::text[]))),
    CONSTRAINT content_versions_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'UNDER_REVIEW'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT content_versions_version_number_check CHECK ((version_number > 0))
);


--
-- TOC entry 279 (class 1259 OID 17940)
-- Name: learning_activity_logs; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.learning_activity_logs (
    activity_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    lesson_id uuid,
    content_id uuid,
    activity_type character varying(50) NOT NULL,
    activity_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    activity_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT learning_activity_logs_activity_metadata_check CHECK ((jsonb_typeof(activity_metadata) = 'object'::text)),
    CONSTRAINT learning_activity_logs_activity_type_check CHECK (((activity_type)::text = ANY ((ARRAY['LESSON_STARTED'::character varying, 'LESSON_COMPLETED'::character varying, 'TOPIC_COMPLETED'::character varying, 'CHAPTER_COMPLETED'::character varying, 'VIDEO_STARTED'::character varying, 'VIDEO_PAUSED'::character varying, 'VIDEO_COMPLETED'::character varying, 'CONTENT_VIEWED'::character varying, 'CONTENT_DOWNLOADED'::character varying, 'BOOKMARK_CREATED'::character varying, 'NOTE_CREATED'::character varying, 'REVISION_STARTED'::character varying, 'REVISION_COMPLETED'::character varying])::text[])))
);


--
-- TOC entry 265 (class 1259 OID 17448)
-- Name: lesson_contents; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.lesson_contents (
    content_id uuid DEFAULT gen_random_uuid() NOT NULL,
    lesson_id uuid NOT NULL,
    content_title character varying(200) NOT NULL,
    content_type character varying(30) NOT NULL,
    display_order integer NOT NULL,
    is_mandatory boolean DEFAULT true NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT lesson_contents_content_type_check CHECK (((content_type)::text = ANY ((ARRAY['TEXT'::character varying, 'PDF'::character varying, 'VIDEO'::character varying, 'AUDIO'::character varying, 'IMAGE'::character varying, 'PRESENTATION'::character varying, 'ANIMATION'::character varying, 'INTERACTIVE'::character varying, 'EXTERNAL_LINK'::character varying])::text[]))),
    CONSTRAINT lesson_contents_display_order_check CHECK ((display_order > 0))
);


--
-- TOC entry 263 (class 1259 OID 17377)
-- Name: lessons; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.lessons (
    lesson_id uuid DEFAULT gen_random_uuid() NOT NULL,
    topic_id uuid NOT NULL,
    lesson_number integer NOT NULL,
    lesson_title character varying(200) NOT NULL,
    description text,
    estimated_duration_minutes integer,
    lesson_type character varying(30) DEFAULT 'MIXED'::character varying NOT NULL,
    is_mandatory boolean DEFAULT true NOT NULL,
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT lessons_estimated_duration_minutes_check CHECK ((estimated_duration_minutes > 0)),
    CONSTRAINT lessons_lesson_number_check CHECK ((lesson_number > 0)),
    CONSTRAINT lessons_lesson_type_check CHECK (((lesson_type)::text = ANY ((ARRAY['TEXT'::character varying, 'VIDEO'::character varying, 'AUDIO'::character varying, 'INTERACTIVE'::character varying, 'MIXED'::character varying])::text[]))),
    CONSTRAINT lessons_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[])))
);


--
-- TOC entry 402 (class 1259 OID 21848)
-- Name: revision_flashcards; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.revision_flashcards (
    flashcard_id uuid DEFAULT gen_random_uuid() NOT NULL,
    summary_version_id uuid NOT NULL,
    front_text text NOT NULL,
    back_text text NOT NULL,
    front_asset_id uuid,
    back_asset_id uuid,
    hint_text text,
    difficulty_level character varying(20) DEFAULT 'MEDIUM'::character varying NOT NULL,
    display_order integer DEFAULT 1 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT revision_flashcards_difficulty_level_check CHECK (((difficulty_level)::text = ANY ((ARRAY['EASY'::character varying, 'MEDIUM'::character varying, 'HARD'::character varying])::text[]))),
    CONSTRAINT revision_flashcards_display_order_check CHECK ((display_order > 0))
);


--
-- TOC entry 278 (class 1259 OID 17902)
-- Name: revision_history; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.revision_history (
    revision_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    topic_id uuid NOT NULL,
    revision_type character varying(30) NOT NULL,
    revision_reason text,
    recommended_by uuid,
    revision_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    recommended_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    duration_seconds integer,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT revision_history_check CHECK (((completed_at IS NULL) OR ((started_at IS NOT NULL) AND (completed_at >= started_at)))),
    CONSTRAINT revision_history_check1 CHECK (((((revision_status)::text = 'COMPLETED'::text) AND (completed_at IS NOT NULL)) OR (((revision_status)::text <> 'COMPLETED'::text) AND (completed_at IS NULL)))),
    CONSTRAINT revision_history_duration_seconds_check CHECK ((duration_seconds >= 0)),
    CONSTRAINT revision_history_revision_status_check CHECK (((revision_status)::text = ANY ((ARRAY['PENDING'::character varying, 'IN_PROGRESS'::character varying, 'COMPLETED'::character varying, 'CANCELLED'::character varying])::text[]))),
    CONSTRAINT revision_history_revision_type_check CHECK (((revision_type)::text = ANY ((ARRAY['SELF_REVISION'::character varying, 'TEACHER_RECOMMENDED'::character varying, 'AI_RECOMMENDED'::character varying, 'ASSESSMENT_BASED'::character varying])::text[])))
);


--
-- TOC entry 401 (class 1259 OID 21810)
-- Name: revision_key_points; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.revision_key_points (
    key_point_id uuid DEFAULT gen_random_uuid() NOT NULL,
    summary_version_id uuid NOT NULL,
    learning_outcome_id uuid,
    point_type character varying(30) NOT NULL,
    point_title character varying(255),
    point_content text NOT NULL,
    display_order integer DEFAULT 1 NOT NULL,
    importance_level character varying(20) DEFAULT 'MEDIUM'::character varying NOT NULL,
    asset_id uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT revision_key_points_display_order_check CHECK ((display_order > 0)),
    CONSTRAINT revision_key_points_importance_level_check CHECK (((importance_level)::text = ANY ((ARRAY['LOW'::character varying, 'MEDIUM'::character varying, 'HIGH'::character varying, 'VERY_HIGH'::character varying])::text[]))),
    CONSTRAINT revision_key_points_point_type_check CHECK (((point_type)::text = ANY ((ARRAY['CONCEPT'::character varying, 'DEFINITION'::character varying, 'FORMULA'::character varying, 'THEOREM'::character varying, 'IMPORTANT_FACT'::character varying, 'EXAMPLE'::character varying, 'DIAGRAM'::character varying, 'COMMON_MISTAKE'::character varying, 'EXAM_TIP'::character varying, 'MNEMONIC'::character varying])::text[])))
);


--
-- TOC entry 399 (class 1259 OID 21692)
-- Name: revision_summaries; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.revision_summaries (
    summary_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    syllabus_version_id uuid NOT NULL,
    unit_id uuid,
    chapter_id uuid,
    topic_id uuid,
    summary_title character varying(255) NOT NULL,
    summary_scope character varying(20) NOT NULL,
    summary_type character varying(30) DEFAULT 'QUICK_SUMMARY'::character varying NOT NULL,
    language_code character varying(20) DEFAULT 'en'::character varying NOT NULL,
    target_word_count integer DEFAULT 100 NOT NULL,
    estimated_reading_seconds integer,
    requires_learning_completion boolean DEFAULT true NOT NULL,
    created_by uuid,
    summary_status character varying(30) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT revision_summaries_check CHECK (((((summary_scope)::text = 'TOPIC'::text) AND (topic_id IS NOT NULL) AND (chapter_id IS NULL) AND (unit_id IS NULL)) OR (((summary_scope)::text = 'CHAPTER'::text) AND (chapter_id IS NOT NULL) AND (topic_id IS NULL) AND (unit_id IS NULL)) OR (((summary_scope)::text = 'UNIT'::text) AND (unit_id IS NOT NULL) AND (chapter_id IS NULL) AND (topic_id IS NULL)) OR (((summary_scope)::text = 'SUBJECT'::text) AND (unit_id IS NULL) AND (chapter_id IS NULL) AND (topic_id IS NULL)))),
    CONSTRAINT revision_summaries_estimated_reading_seconds_check CHECK ((estimated_reading_seconds > 0)),
    CONSTRAINT revision_summaries_summary_scope_check CHECK (((summary_scope)::text = ANY ((ARRAY['TOPIC'::character varying, 'CHAPTER'::character varying, 'UNIT'::character varying, 'SUBJECT'::character varying])::text[]))),
    CONSTRAINT revision_summaries_summary_status_check CHECK (((summary_status)::text = ANY ((ARRAY['DRAFT'::character varying, 'UNDER_REVIEW'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT revision_summaries_summary_type_check CHECK (((summary_type)::text = ANY ((ARRAY['QUICK_SUMMARY'::character varying, 'DETAILED_SUMMARY'::character varying, 'EXAM_REVISION'::character varying, 'FORMULA_SHEET'::character varying, 'KEY_CONCEPTS'::character varying, 'VISUAL_SUMMARY'::character varying])::text[]))),
    CONSTRAINT revision_summaries_target_word_count_check CHECK ((target_word_count > 0))
);


--
-- TOC entry 400 (class 1259 OID 21752)
-- Name: revision_summary_versions; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.revision_summary_versions (
    summary_version_id uuid DEFAULT gen_random_uuid() NOT NULL,
    summary_id uuid NOT NULL,
    version_number integer DEFAULT 1 NOT NULL,
    summary_text text NOT NULL,
    summary_html text,
    structured_summary jsonb DEFAULT '{}'::jsonb NOT NULL,
    source_references jsonb DEFAULT '[]'::jsonb NOT NULL,
    word_count integer,
    source_type character varying(30) DEFAULT 'MANUAL'::character varying NOT NULL,
    visual_asset_id uuid,
    audio_asset_id uuid,
    created_by uuid,
    reviewed_by uuid,
    review_comments text,
    reviewed_at timestamp with time zone,
    version_status character varying(30) DEFAULT 'DRAFT'::character varying NOT NULL,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT revision_summary_versions_check CHECK ((((version_status)::text <> ALL ((ARRAY['APPROVED'::character varying, 'PUBLISHED'::character varying])::text[])) OR ((reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL)))),
    CONSTRAINT revision_summary_versions_check1 CHECK ((((version_status)::text <> 'PUBLISHED'::text) OR (published_at IS NOT NULL))),
    CONSTRAINT revision_summary_versions_source_type_check CHECK (((source_type)::text = ANY ((ARRAY['MANUAL'::character varying, 'AI_GENERATED'::character varying, 'AI_ASSISTED'::character varying])::text[]))),
    CONSTRAINT revision_summary_versions_summary_text_check CHECK ((btrim(summary_text) <> ''::text)),
    CONSTRAINT revision_summary_versions_version_number_check CHECK ((version_number > 0)),
    CONSTRAINT revision_summary_versions_version_status_check CHECK (((version_status)::text = ANY ((ARRAY['DRAFT'::character varying, 'UNDER_REVIEW'::character varying, 'APPROVED'::character varying, 'PUBLISHED'::character varying, 'REJECTED'::character varying, 'ARCHIVED'::character varying])::text[]))),
    CONSTRAINT revision_summary_versions_word_count_check CHECK ((word_count >= 0))
);


--
-- TOC entry 273 (class 1259 OID 17742)
-- Name: student_chapter_progress; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.student_chapter_progress (
    chapter_progress_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    chapter_id uuid NOT NULL,
    completion_percentage numeric(5,2) DEFAULT 0 NOT NULL,
    progress_status character varying(30) DEFAULT 'NOT_STARTED'::character varying NOT NULL,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    last_accessed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT student_chapter_progress_check CHECK (((((progress_status)::text = 'COMPLETED'::text) AND (completion_percentage = (100)::numeric) AND (completed_at IS NOT NULL)) OR (((progress_status)::text <> 'COMPLETED'::text) AND (completion_percentage < (100)::numeric) AND (completed_at IS NULL)))),
    CONSTRAINT student_chapter_progress_completion_percentage_check CHECK (((completion_percentage >= (0)::numeric) AND (completion_percentage <= (100)::numeric))),
    CONSTRAINT student_chapter_progress_progress_status_check CHECK (((progress_status)::text = ANY ((ARRAY['NOT_STARTED'::character varying, 'IN_PROGRESS'::character varying, 'COMPLETED'::character varying])::text[])))
);


--
-- TOC entry 271 (class 1259 OID 17678)
-- Name: student_lesson_progress; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.student_lesson_progress (
    lesson_progress_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    lesson_id uuid NOT NULL,
    completion_percentage numeric(5,2) DEFAULT 0 NOT NULL,
    progress_status character varying(30) DEFAULT 'NOT_STARTED'::character varying NOT NULL,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    last_accessed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT student_lesson_progress_check CHECK (((((progress_status)::text = 'COMPLETED'::text) AND (completion_percentage = (100)::numeric) AND (completed_at IS NOT NULL)) OR (((progress_status)::text <> 'COMPLETED'::text) AND (completion_percentage < (100)::numeric) AND (completed_at IS NULL)))),
    CONSTRAINT student_lesson_progress_completion_percentage_check CHECK (((completion_percentage >= (0)::numeric) AND (completion_percentage <= (100)::numeric))),
    CONSTRAINT student_lesson_progress_progress_status_check CHECK (((progress_status)::text = ANY ((ARRAY['NOT_STARTED'::character varying, 'IN_PROGRESS'::character varying, 'COMPLETED'::character varying])::text[])))
);


--
-- TOC entry 277 (class 1259 OID 17873)
-- Name: student_notes; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.student_notes (
    note_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    lesson_id uuid NOT NULL,
    note_title character varying(200),
    note_content text NOT NULL,
    is_pinned boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT student_notes_note_content_check CHECK ((length(TRIM(BOTH FROM note_content)) > 0))
);


--
-- TOC entry 403 (class 1259 OID 21887)
-- Name: student_revision_sessions; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.student_revision_sessions (
    revision_session_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    summary_version_id uuid NOT NULL,
    trigger_attempt_id uuid,
    revision_reason character varying(40) DEFAULT 'SELF_REVISION'::character varying NOT NULL,
    session_status character varying(30) DEFAULT 'IN_PROGRESS'::character varying NOT NULL,
    started_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    completed_at timestamp with time zone,
    duration_seconds integer,
    completion_percentage numeric(5,2) DEFAULT 0 NOT NULL,
    flashcards_reviewed integer DEFAULT 0 NOT NULL,
    student_feedback text,
    usefulness_rating smallint,
    session_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT student_revision_sessions_check CHECK (((completed_at IS NULL) OR (completed_at >= started_at))),
    CONSTRAINT student_revision_sessions_check1 CHECK ((((session_status)::text <> 'COMPLETED'::text) OR ((completed_at IS NOT NULL) AND (completion_percentage = (100)::numeric)))),
    CONSTRAINT student_revision_sessions_completion_percentage_check CHECK (((completion_percentage >= (0)::numeric) AND (completion_percentage <= (100)::numeric))),
    CONSTRAINT student_revision_sessions_duration_seconds_check CHECK ((duration_seconds >= 0)),
    CONSTRAINT student_revision_sessions_flashcards_reviewed_check CHECK ((flashcards_reviewed >= 0)),
    CONSTRAINT student_revision_sessions_revision_reason_check CHECK (((revision_reason)::text = ANY ((ARRAY['SELF_REVISION'::character varying, 'ASSESSMENT_FAILED'::character varying, 'TEACHER_RECOMMENDED'::character varying, 'AI_RECOMMENDED'::character varying, 'EXAM_PREPARATION'::character varying, 'UNIT_REVISION'::character varying])::text[]))),
    CONSTRAINT student_revision_sessions_session_status_check CHECK (((session_status)::text = ANY ((ARRAY['IN_PROGRESS'::character varying, 'COMPLETED'::character varying, 'ABANDONED'::character varying])::text[]))),
    CONSTRAINT student_revision_sessions_usefulness_rating_check CHECK (((usefulness_rating >= 1) AND (usefulness_rating <= 5)))
);


--
-- TOC entry 272 (class 1259 OID 17710)
-- Name: student_topic_progress; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.student_topic_progress (
    topic_progress_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    topic_id uuid NOT NULL,
    completion_percentage numeric(5,2) DEFAULT 0 NOT NULL,
    progress_status character varying(30) DEFAULT 'NOT_STARTED'::character varying NOT NULL,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    last_accessed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT student_topic_progress_check CHECK (((((progress_status)::text = 'COMPLETED'::text) AND (completion_percentage = (100)::numeric) AND (completed_at IS NOT NULL)) OR (((progress_status)::text <> 'COMPLETED'::text) AND (completion_percentage < (100)::numeric) AND (completed_at IS NULL)))),
    CONSTRAINT student_topic_progress_completion_percentage_check CHECK (((completion_percentage >= (0)::numeric) AND (completion_percentage <= (100)::numeric))),
    CONSTRAINT student_topic_progress_progress_status_check CHECK (((progress_status)::text = ANY ((ARRAY['NOT_STARTED'::character varying, 'IN_PROGRESS'::character varying, 'COMPLETED'::character varying])::text[])))
);


--
-- TOC entry 275 (class 1259 OID 17813)
-- Name: study_sessions; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.study_sessions (
    study_session_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    lesson_id uuid,
    session_type character varying(30) NOT NULL,
    started_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ended_at timestamp with time zone,
    active_duration_seconds integer DEFAULT 0 NOT NULL,
    session_status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    device_info text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT study_sessions_active_duration_seconds_check CHECK ((active_duration_seconds >= 0)),
    CONSTRAINT study_sessions_check CHECK (((ended_at IS NULL) OR (ended_at >= started_at))),
    CONSTRAINT study_sessions_check1 CHECK (((((session_status)::text = 'ACTIVE'::text) AND (ended_at IS NULL)) OR (((session_status)::text <> 'ACTIVE'::text) AND (ended_at IS NOT NULL)))),
    CONSTRAINT study_sessions_check2 CHECK (((ended_at IS NULL) OR ((active_duration_seconds)::numeric <= EXTRACT(epoch FROM (ended_at - started_at))))),
    CONSTRAINT study_sessions_session_status_check CHECK (((session_status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'COMPLETED'::character varying, 'ABANDONED'::character varying])::text[]))),
    CONSTRAINT study_sessions_session_type_check CHECK (((session_type)::text = ANY ((ARRAY['READING'::character varying, 'VIDEO'::character varying, 'PRACTICE'::character varying, 'REVISION'::character varying, 'AI_TUTOR'::character varying, 'GENERAL'::character varying])::text[])))
);


--
-- TOC entry 412 (class 1259 OID 22297)
-- Name: v_published_revision_summaries; Type: VIEW; Schema: learning; Owner: -
--

CREATE VIEW learning.v_published_revision_summaries WITH (security_invoker='true') AS
 SELECT s.summary_id,
    s.tenant_id,
    s.syllabus_version_id,
    s.unit_id,
    s.chapter_id,
    s.topic_id,
    s.summary_title,
    s.summary_scope,
    s.summary_type,
    s.language_code,
    s.estimated_reading_seconds,
    s.requires_learning_completion,
    v.summary_version_id,
    v.version_number,
    v.summary_text,
    v.structured_summary,
    v.word_count,
    v.visual_asset_id,
    v.audio_asset_id,
    v.published_at
   FROM (learning.revision_summaries s
     JOIN learning.revision_summary_versions v ON ((v.summary_id = s.summary_id)))
  WHERE (((s.summary_status)::text = 'PUBLISHED'::text) AND ((v.version_status)::text = 'PUBLISHED'::text));


--
-- TOC entry 246 (class 1259 OID 16853)
-- Name: schools; Type: TABLE; Schema: school; Owner: -
--

CREATE TABLE school.schools (
    school_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    school_name character varying(200) NOT NULL,
    school_code character varying(50) NOT NULL,
    email character varying(255),
    phone character varying(20),
    address text,
    city character varying(100),
    state character varying(100),
    country character varying(100) DEFAULT 'India'::character varying,
    status character varying(20) DEFAULT 'ACTIVE'::character varying,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT schools_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying, 'SUSPENDED'::character varying])::text[])))
);


--
-- TOC entry 413 (class 1259 OID 22302)
-- Name: v_student_topic_revision_eligibility; Type: VIEW; Schema: learning; Owner: -
--

CREATE VIEW learning.v_student_topic_revision_eligibility WITH (security_invoker='true') AS
 SELECT p.enrolment_id,
    p.topic_id,
    p.completion_percentage,
    p.progress_status,
    p.completed_at,
    s.summary_id,
    s.summary_version_id,
    s.summary_title,
    s.language_code
   FROM (((learning.student_topic_progress p
     JOIN school.student_enrolments e ON ((e.enrolment_id = p.enrolment_id)))
     JOIN school.schools sc ON ((sc.school_id = e.school_id)))
     JOIN learning.v_published_revision_summaries s ON ((s.topic_id = p.topic_id)))
  WHERE ((p.completion_percentage = (100)::numeric) AND ((p.progress_status)::text = 'COMPLETED'::text) AND ((e.status)::text = 'ACTIVE'::text) AND ((s.tenant_id IS NULL) OR (s.tenant_id = sc.tenant_id)));


--
-- TOC entry 414 (class 1259 OID 22307)
-- Name: v_student_unit_revision_eligibility; Type: VIEW; Schema: learning; Owner: -
--

CREATE VIEW learning.v_student_unit_revision_eligibility WITH (security_invoker='true') AS
 WITH unit_topics AS (
         SELECT c.unit_id,
            count(DISTINCT t.topic_id) AS total_topics
           FROM (academic.chapters c
             JOIN academic.topics t ON ((t.chapter_id = c.chapter_id)))
          WHERE (((c.status)::text = 'PUBLISHED'::text) AND ((t.status)::text = 'PUBLISHED'::text))
          GROUP BY c.unit_id
        ), student_completed_topics AS (
         SELECT p_1.enrolment_id,
            c.unit_id,
            count(DISTINCT p_1.topic_id) AS completed_topics
           FROM ((learning.student_topic_progress p_1
             JOIN academic.topics t ON ((t.topic_id = p_1.topic_id)))
             JOIN academic.chapters c ON ((c.chapter_id = t.chapter_id)))
          WHERE ((p_1.completion_percentage = (100)::numeric) AND ((p_1.progress_status)::text = 'COMPLETED'::text) AND ((c.status)::text = 'PUBLISHED'::text) AND ((t.status)::text = 'PUBLISHED'::text))
          GROUP BY p_1.enrolment_id, c.unit_id
        )
 SELECT p.enrolment_id,
    p.unit_id,
    u.total_topics,
    p.completed_topics,
    s.summary_id,
    s.summary_version_id,
    s.summary_title,
    s.language_code
   FROM ((((student_completed_topics p
     JOIN unit_topics u ON ((u.unit_id = p.unit_id)))
     JOIN school.student_enrolments e ON ((e.enrolment_id = p.enrolment_id)))
     JOIN school.schools sc ON ((sc.school_id = e.school_id)))
     JOIN learning.v_published_revision_summaries s ON ((s.unit_id = p.unit_id)))
  WHERE ((p.completed_topics = u.total_topics) AND (u.total_topics > 0) AND ((e.status)::text = 'ACTIVE'::text) AND ((s.tenant_id IS NULL) OR (s.tenant_id = sc.tenant_id)));


--
-- TOC entry 270 (class 1259 OID 17636)
-- Name: video_captions; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.video_captions (
    caption_id uuid DEFAULT gen_random_uuid() NOT NULL,
    video_id uuid NOT NULL,
    caption_asset_id uuid NOT NULL,
    language_code character varying(15) NOT NULL,
    caption_format character varying(20) DEFAULT 'VTT'::character varying NOT NULL,
    caption_source character varying(20) DEFAULT 'MANUAL'::character varying NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT video_captions_caption_format_check CHECK (((caption_format)::text = ANY ((ARRAY['SRT'::character varying, 'VTT'::character varying, 'TTML'::character varying])::text[]))),
    CONSTRAINT video_captions_caption_source_check CHECK (((caption_source)::text = ANY ((ARRAY['MANUAL'::character varying, 'AI_GENERATED'::character varying])::text[]))),
    CONSTRAINT video_captions_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[])))
);


--
-- TOC entry 342 (class 1259 OID 19909)
-- Name: video_chapters; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.video_chapters (
    video_chapter_id uuid DEFAULT gen_random_uuid() NOT NULL,
    video_id uuid NOT NULL,
    chapter_title character varying(200) NOT NULL,
    start_seconds integer NOT NULL,
    end_seconds integer NOT NULL,
    CONSTRAINT video_chapters_check CHECK ((end_seconds > start_seconds)),
    CONSTRAINT video_chapters_start_seconds_check CHECK ((start_seconds >= 0))
);


--
-- TOC entry 346 (class 1259 OID 19998)
-- Name: video_feedback; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.video_feedback (
    video_feedback_id uuid DEFAULT gen_random_uuid() NOT NULL,
    video_id uuid NOT NULL,
    enrolment_id uuid NOT NULL,
    rating integer,
    feedback_text text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT video_feedback_rating_check CHECK (((rating >= 1) AND (rating <= 5)))
);


--
-- TOC entry 344 (class 1259 OID 19952)
-- Name: video_interaction_responses; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.video_interaction_responses (
    response_id uuid DEFAULT gen_random_uuid() NOT NULL,
    interaction_id uuid NOT NULL,
    enrolment_id uuid NOT NULL,
    response_data jsonb,
    is_correct boolean,
    responded_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 343 (class 1259 OID 19927)
-- Name: video_interactions; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.video_interactions (
    interaction_id uuid DEFAULT gen_random_uuid() NOT NULL,
    video_id uuid NOT NULL,
    interaction_type character varying(30) NOT NULL,
    timestamp_seconds integer NOT NULL,
    question_id uuid,
    interaction_data jsonb,
    is_mandatory boolean DEFAULT false,
    CONSTRAINT video_interactions_interaction_type_check CHECK (((interaction_type)::text = ANY ((ARRAY['QUIZ'::character varying, 'POLL'::character varying, 'NOTE'::character varying, 'CHECKPOINT'::character varying])::text[]))),
    CONSTRAINT video_interactions_timestamp_seconds_check CHECK ((timestamp_seconds >= 0))
);


--
-- TOC entry 269 (class 1259 OID 17597)
-- Name: video_metadata; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.video_metadata (
    video_id uuid DEFAULT gen_random_uuid() NOT NULL,
    asset_id uuid NOT NULL,
    video_title character varying(255) NOT NULL,
    description text,
    duration_seconds integer NOT NULL,
    resolution_width integer,
    resolution_height integer,
    video_format character varying(30),
    thumbnail_asset_id uuid,
    video_type character varying(30) DEFAULT 'RECORDED'::character varying NOT NULL,
    language_code character varying(15) DEFAULT 'en'::character varying NOT NULL,
    processing_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT video_metadata_duration_seconds_check CHECK ((duration_seconds > 0)),
    CONSTRAINT video_metadata_processing_status_check CHECK (((processing_status)::text = ANY ((ARRAY['PENDING'::character varying, 'PROCESSING'::character varying, 'COMPLETED'::character varying, 'FAILED'::character varying])::text[]))),
    CONSTRAINT video_metadata_resolution_height_check CHECK ((resolution_height > 0)),
    CONSTRAINT video_metadata_resolution_width_check CHECK ((resolution_width > 0)),
    CONSTRAINT video_metadata_video_type_check CHECK (((video_type)::text = ANY ((ARRAY['RECORDED'::character varying, 'ANIMATED'::character varying, 'AI_GENERATED'::character varying, 'SCREEN_RECORDING'::character varying])::text[])))
);


--
-- TOC entry 345 (class 1259 OID 19974)
-- Name: video_playback_events; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.video_playback_events (
    playback_event_id uuid DEFAULT gen_random_uuid() NOT NULL,
    video_id uuid NOT NULL,
    enrolment_id uuid NOT NULL,
    event_type character varying(30) NOT NULL,
    position_seconds numeric(12,2),
    playback_speed numeric(4,2),
    event_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT video_playback_events_event_type_check CHECK (((event_type)::text = ANY ((ARRAY['PLAY'::character varying, 'PAUSE'::character varying, 'SEEK'::character varying, 'COMPLETE'::character varying, 'BUFFER'::character varying, 'SPEED_CHANGE'::character varying])::text[]))),
    CONSTRAINT video_playback_events_playback_speed_check CHECK ((playback_speed > (0)::numeric)),
    CONSTRAINT video_playback_events_position_seconds_check CHECK ((position_seconds >= (0)::numeric))
);


--
-- TOC entry 416 (class 1259 OID 22362)
-- Name: video_watch_coverage; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.video_watch_coverage (
    enrolment_id uuid NOT NULL,
    video_id uuid NOT NULL,
    watched_ranges int4multirange DEFAULT '{}'::int4multirange NOT NULL,
    last_position integer DEFAULT 0 NOT NULL,
    last_heartbeat timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT video_watch_coverage_last_position_check CHECK ((last_position >= 0))
);


--
-- TOC entry 274 (class 1259 OID 17774)
-- Name: video_watch_history; Type: TABLE; Schema: learning; Owner: -
--

CREATE TABLE learning.video_watch_history (
    watch_history_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    video_id uuid NOT NULL,
    last_position_seconds integer DEFAULT 0 NOT NULL,
    total_watch_seconds bigint DEFAULT 0 NOT NULL,
    watch_percentage numeric(5,2) DEFAULT 0 NOT NULL,
    watch_count integer DEFAULT 0 NOT NULL,
    is_completed boolean DEFAULT false NOT NULL,
    first_watched_at timestamp with time zone,
    last_watched_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT video_watch_history_last_position_seconds_check CHECK ((last_position_seconds >= 0)),
    CONSTRAINT video_watch_history_total_watch_seconds_check CHECK ((total_watch_seconds >= 0)),
    CONSTRAINT video_watch_history_watch_count_check CHECK ((watch_count >= 0)),
    CONSTRAINT video_watch_history_watch_percentage_check CHECK (((watch_percentage >= (0)::numeric) AND (watch_percentage <= (100)::numeric)))
);


--
-- TOC entry 294 (class 1259 OID 18563)
-- Name: chapter_prerequisites; Type: TABLE; Schema: progression; Owner: -
--

CREATE TABLE progression.chapter_prerequisites (
    prerequisite_id uuid DEFAULT gen_random_uuid() NOT NULL,
    syllabus_version_id uuid NOT NULL,
    chapter_id uuid NOT NULL,
    prerequisite_chapter_id uuid NOT NULL,
    is_mandatory boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chapter_prerequisites_check CHECK ((chapter_id <> prerequisite_chapter_id))
);


--
-- TOC entry 298 (class 1259 OID 18735)
-- Name: chapter_unlock_history; Type: TABLE; Schema: progression; Owner: -
--

CREATE TABLE progression.chapter_unlock_history (
    history_id uuid DEFAULT gen_random_uuid() NOT NULL,
    chapter_access_id uuid NOT NULL,
    progression_evaluation_id uuid,
    override_id uuid,
    previous_status character varying(20),
    new_status character varying(20) NOT NULL,
    change_source character varying(30) NOT NULL,
    change_reason text,
    changed_by uuid,
    changed_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chapter_unlock_history_change_source_check CHECK (((change_source)::text = ANY ((ARRAY['INITIAL_ACCESS'::character varying, 'ASSESSMENT_PASSED'::character varying, 'FACULTY_OVERRIDE'::character varying, 'ADMIN_OVERRIDE'::character varying, 'SYSTEM'::character varying])::text[]))),
    CONSTRAINT chapter_unlock_history_check CHECK (((previous_status IS NULL) OR ((previous_status)::text <> (new_status)::text))),
    CONSTRAINT chapter_unlock_history_check1 CHECK ((((change_source)::text <> 'ASSESSMENT_PASSED'::text) OR (progression_evaluation_id IS NOT NULL))),
    CONSTRAINT chapter_unlock_history_check2 CHECK ((((change_source)::text <> 'FACULTY_OVERRIDE'::text) OR (override_id IS NOT NULL))),
    CONSTRAINT chapter_unlock_history_new_status_check CHECK (((new_status)::text = ANY ((ARRAY['LOCKED'::character varying, 'UNLOCKED'::character varying])::text[]))),
    CONSTRAINT chapter_unlock_history_previous_status_check CHECK (((previous_status)::text = ANY ((ARRAY['LOCKED'::character varying, 'UNLOCKED'::character varying])::text[])))
);


--
-- TOC entry 297 (class 1259 OID 18688)
-- Name: faculty_overrides; Type: TABLE; Schema: progression; Owner: -
--

CREATE TABLE progression.faculty_overrides (
    override_id uuid DEFAULT gen_random_uuid() NOT NULL,
    enrolment_id uuid NOT NULL,
    chapter_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    approved_by uuid,
    override_reason text NOT NULL,
    override_status character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    decision_comments text,
    requested_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    decided_at timestamp with time zone,
    applied_at timestamp with time zone,
    CONSTRAINT faculty_overrides_check CHECK ((((override_status)::text <> ALL ((ARRAY['APPROVED'::character varying, 'REJECTED'::character varying, 'APPLIED'::character varying])::text[])) OR ((approved_by IS NOT NULL) AND (decided_at IS NOT NULL)))),
    CONSTRAINT faculty_overrides_check1 CHECK ((((override_status)::text <> 'APPLIED'::text) OR (applied_at IS NOT NULL))),
    CONSTRAINT faculty_overrides_override_reason_check CHECK ((length(TRIM(BOTH FROM override_reason)) > 0)),
    CONSTRAINT faculty_overrides_override_status_check CHECK (((override_status)::text = ANY ((ARRAY['PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'APPLIED'::character varying, 'CANCELLED'::character varying])::text[])))
);


--
-- TOC entry 296 (class 1259 OID 18627)
-- Name: progression_evaluations; Type: TABLE; Schema: progression; Owner: -
--

CREATE TABLE progression.progression_evaluations (
    progression_evaluation_id uuid DEFAULT gen_random_uuid() NOT NULL,
    result_id uuid NOT NULL,
    enrolment_id uuid NOT NULL,
    syllabus_version_id uuid NOT NULL,
    chapter_id uuid NOT NULL,
    next_chapter_id uuid,
    policy_id uuid NOT NULL,
    evaluation_number integer DEFAULT 1 NOT NULL,
    obtained_marks numeric(10,2) NOT NULL,
    total_marks numeric(10,2) NOT NULL,
    score_percentage numeric(12,6) GENERATED ALWAYS AS (((obtained_marks * 100.0) / total_marks)) STORED,
    threshold_percentage numeric(5,2) NOT NULL,
    comparison_operator character varying(10) NOT NULL,
    evaluation_outcome character varying(30) NOT NULL,
    progression_action character varying(40) NOT NULL,
    evaluation_reason text,
    evaluated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT progression_evaluations_check CHECK ((obtained_marks <= total_marks)),
    CONSTRAINT progression_evaluations_check1 CHECK (((next_chapter_id IS NULL) OR (next_chapter_id <> chapter_id))),
    CONSTRAINT progression_evaluations_comparison_operator_check CHECK (((comparison_operator)::text = ANY ((ARRAY['GT'::character varying, 'GTE'::character varying])::text[]))),
    CONSTRAINT progression_evaluations_evaluation_number_check CHECK ((evaluation_number > 0)),
    CONSTRAINT progression_evaluations_evaluation_outcome_check CHECK (((evaluation_outcome)::text = ANY ((ARRAY['PASSED'::character varying, 'FAILED'::character varying, 'THRESHOLD_NOT_EXCEEDED'::character varying])::text[]))),
    CONSTRAINT progression_evaluations_obtained_marks_check CHECK ((obtained_marks >= (0)::numeric)),
    CONSTRAINT progression_evaluations_progression_action_check CHECK (((progression_action)::text = ANY ((ARRAY['NEXT_CHAPTER_UNLOCKED'::character varying, 'KEEP_LOCKED'::character varying, 'REVISION_RECOMMENDED'::character varying, 'NO_NEXT_CHAPTER'::character varying, 'ALREADY_UNLOCKED'::character varying, 'PREREQUISITE_PENDING'::character varying])::text[]))),
    CONSTRAINT progression_evaluations_threshold_percentage_check CHECK (((threshold_percentage >= (0)::numeric) AND (threshold_percentage <= (100)::numeric))),
    CONSTRAINT progression_evaluations_total_marks_check CHECK ((total_marks > (0)::numeric))
);


--
-- TOC entry 293 (class 1259 OID 18521)
-- Name: progression_policies; Type: TABLE; Schema: progression; Owner: -
--

CREATE TABLE progression.progression_policies (
    policy_id uuid DEFAULT gen_random_uuid() NOT NULL,
    syllabus_version_id uuid NOT NULL,
    policy_name character varying(150) NOT NULL,
    threshold_percentage numeric(5,2) DEFAULT 70 NOT NULL,
    comparison_operator character varying(10) DEFAULT 'GT'::character varying NOT NULL,
    require_finalized_result boolean DEFAULT true NOT NULL,
    allow_reassessment boolean DEFAULT true NOT NULL,
    allow_faculty_override boolean DEFAULT true NOT NULL,
    recommend_revision boolean DEFAULT true NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT progression_policies_comparison_operator_check CHECK (((comparison_operator)::text = ANY ((ARRAY['GT'::character varying, 'GTE'::character varying])::text[]))),
    CONSTRAINT progression_policies_threshold_percentage_check CHECK (((threshold_percentage >= (0)::numeric) AND (threshold_percentage <= (100)::numeric)))
);


--
-- TOC entry 300 (class 1259 OID 18811)
-- Name: v_progression_results; Type: VIEW; Schema: progression; Owner: -
--

CREATE VIEW progression.v_progression_results AS
 SELECT pe.progression_evaluation_id,
    pe.enrolment_id,
    pe.chapter_id,
    c.chapter_title,
    pe.obtained_marks,
    pe.total_marks,
    pe.score_percentage,
    pe.evaluation_outcome,
    pe.progression_action,
    pe.evaluated_at
   FROM (progression.progression_evaluations pe
     JOIN academic.chapters c ON ((c.chapter_id = pe.chapter_id)));


--
-- TOC entry 299 (class 1259 OID 18798)
-- Name: v_student_chapter_access; Type: VIEW; Schema: progression; Owner: -
--

CREATE VIEW progression.v_student_chapter_access AS
 SELECT sca.chapter_access_id,
    sca.enrolment_id,
    se.student_id,
    se.school_id,
    se.section_id,
    c.syllabus_version_id,
    sv.class_subject_id,
    c.chapter_id,
    c.chapter_number,
    c.chapter_title,
    sca.access_status,
    sca.unlock_method,
    sca.unlocked_at,
    sca.unlock_reason,
    sca.updated_at
   FROM (((progression.student_chapter_access sca
     JOIN school.student_enrolments se ON ((sca.enrolment_id = se.enrolment_id)))
     JOIN academic.chapters c ON ((sca.chapter_id = c.chapter_id)))
     JOIN academic.syllabus_versions sv ON ((c.syllabus_version_id = sv.syllabus_version_id)));


--
-- TOC entry 247 (class 1259 OID 16876)
-- Name: campuses; Type: TABLE; Schema: school; Owner: -
--

CREATE TABLE school.campuses (
    campus_id uuid DEFAULT gen_random_uuid() NOT NULL,
    school_id uuid NOT NULL,
    campus_name character varying(150) NOT NULL,
    campus_code character varying(50) NOT NULL,
    address text,
    city character varying(100),
    status character varying(20) DEFAULT 'ACTIVE'::character varying,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT campuses_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- TOC entry 314 (class 1259 OID 19193)
-- Name: classrooms; Type: TABLE; Schema: school; Owner: -
--

CREATE TABLE school.classrooms (
    classroom_id uuid DEFAULT gen_random_uuid() NOT NULL,
    school_id uuid NOT NULL,
    campus_id uuid,
    room_code character varying(50) NOT NULL,
    room_name character varying(150),
    capacity integer,
    room_type character varying(30) DEFAULT 'CLASSROOM'::character varying,
    CONSTRAINT classrooms_capacity_check CHECK ((capacity > 0))
);


--
-- TOC entry 321 (class 1259 OID 19399)
-- Name: parent_feedback; Type: TABLE; Schema: school; Owner: -
--

CREATE TABLE school.parent_feedback (
    feedback_id uuid DEFAULT gen_random_uuid() NOT NULL,
    parent_id uuid NOT NULL,
    school_id uuid NOT NULL,
    feedback_category character varying(50),
    feedback_text text NOT NULL,
    rating integer,
    status character varying(20) DEFAULT 'OPEN'::character varying,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT parent_feedback_rating_check CHECK (((rating >= 1) AND (rating <= 5)))
);


--
-- TOC entry 320 (class 1259 OID 19365)
-- Name: parent_meetings; Type: TABLE; Schema: school; Owner: -
--

CREATE TABLE school.parent_meetings (
    meeting_id uuid DEFAULT gen_random_uuid() NOT NULL,
    parent_id uuid NOT NULL,
    teacher_id uuid NOT NULL,
    enrolment_id uuid NOT NULL,
    meeting_title character varying(200) NOT NULL,
    scheduled_at timestamp with time zone NOT NULL,
    duration_minutes integer DEFAULT 30,
    meeting_url text,
    meeting_notes text,
    status character varying(20) DEFAULT 'SCHEDULED'::character varying,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT parent_meetings_duration_minutes_check CHECK ((duration_minutes > 0)),
    CONSTRAINT parent_meetings_status_check CHECK (((status)::text = ANY ((ARRAY['SCHEDULED'::character varying, 'COMPLETED'::character varying, 'CANCELLED'::character varying])::text[])))
);


--
-- TOC entry 319 (class 1259 OID 19333)
-- Name: parent_student_links; Type: TABLE; Schema: school; Owner: -
--

CREATE TABLE school.parent_student_links (
    parent_student_link_id uuid DEFAULT gen_random_uuid() NOT NULL,
    parent_id uuid NOT NULL,
    student_id uuid NOT NULL,
    relationship_type character varying(30) NOT NULL,
    is_primary_contact boolean DEFAULT false,
    is_verified boolean DEFAULT false,
    verified_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT parent_student_links_check CHECK ((parent_id <> student_id)),
    CONSTRAINT parent_student_links_relationship_type_check CHECK (((relationship_type)::text = ANY ((ARRAY['FATHER'::character varying, 'MOTHER'::character varying, 'GUARDIAN'::character varying, 'OTHER'::character varying])::text[])))
);


--
-- TOC entry 316 (class 1259 OID 19245)
-- Name: periods; Type: TABLE; Schema: school; Owner: -
--

CREATE TABLE school.periods (
    period_id uuid DEFAULT gen_random_uuid() NOT NULL,
    school_id uuid NOT NULL,
    period_number integer NOT NULL,
    period_name character varying(100),
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    is_break boolean DEFAULT false,
    CONSTRAINT periods_check CHECK ((end_time > start_time)),
    CONSTRAINT periods_period_number_check CHECK ((period_number > 0))
);


--
-- TOC entry 315 (class 1259 OID 19216)
-- Name: teacher_assignments; Type: TABLE; Schema: school; Owner: -
--

CREATE TABLE school.teacher_assignments (
    teacher_assignment_id uuid DEFAULT gen_random_uuid() NOT NULL,
    teacher_id uuid NOT NULL,
    section_id uuid NOT NULL,
    class_subject_id uuid NOT NULL,
    is_active boolean DEFAULT true,
    assigned_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- TOC entry 318 (class 1259 OID 19302)
-- Name: timetable_exceptions; Type: TABLE; Schema: school; Owner: -
--

CREATE TABLE school.timetable_exceptions (
    exception_id uuid DEFAULT gen_random_uuid() NOT NULL,
    timetable_id uuid NOT NULL,
    exception_date date NOT NULL,
    exception_type character varying(30) NOT NULL,
    substitute_teacher_id uuid,
    reason text,
    CONSTRAINT timetable_exceptions_exception_type_check CHECK (((exception_type)::text = ANY ((ARRAY['CANCELLED'::character varying, 'SUBSTITUTION'::character varying, 'RESCHEDULED'::character varying])::text[])))
);


--
-- TOC entry 317 (class 1259 OID 19266)
-- Name: timetables; Type: TABLE; Schema: school; Owner: -
--

CREATE TABLE school.timetables (
    timetable_id uuid DEFAULT gen_random_uuid() NOT NULL,
    section_id uuid NOT NULL,
    teacher_assignment_id uuid NOT NULL,
    classroom_id uuid,
    period_id uuid NOT NULL,
    day_of_week integer NOT NULL,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT timetables_day_of_week_check CHECK (((day_of_week >= 1) AND (day_of_week <= 7)))
);


--
-- TOC entry 6866 (class 2606 OID 16912)
-- Name: academic_years academic_years_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.academic_years
    ADD CONSTRAINT academic_years_pkey PRIMARY KEY (academic_year_id);


--
-- TOC entry 6868 (class 2606 OID 16914)
-- Name: academic_years academic_years_school_id_year_name_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.academic_years
    ADD CONSTRAINT academic_years_school_id_year_name_key UNIQUE (school_id, year_name);


--
-- TOC entry 6883 (class 2606 OID 16991)
-- Name: board_versions board_versions_board_id_version_name_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.board_versions
    ADD CONSTRAINT board_versions_board_id_version_name_key UNIQUE (board_id, version_name);


--
-- TOC entry 6885 (class 2606 OID 16989)
-- Name: board_versions board_versions_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.board_versions
    ADD CONSTRAINT board_versions_pkey PRIMARY KEY (board_version_id);


--
-- TOC entry 6879 (class 2606 OID 16973)
-- Name: boards boards_board_code_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.boards
    ADD CONSTRAINT boards_board_code_key UNIQUE (board_code);


--
-- TOC entry 6881 (class 2606 OID 16971)
-- Name: boards boards_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.boards
    ADD CONSTRAINT boards_pkey PRIMARY KEY (board_id);


--
-- TOC entry 6931 (class 2606 OID 17303)
-- Name: chapters chapters_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.chapters
    ADD CONSTRAINT chapters_pkey PRIMARY KEY (chapter_id);


--
-- TOC entry 6933 (class 2606 OID 17305)
-- Name: chapters chapters_syllabus_version_id_chapter_number_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.chapters
    ADD CONSTRAINT chapters_syllabus_version_id_chapter_number_key UNIQUE (syllabus_version_id, chapter_number);


--
-- TOC entry 6911 (class 2606 OID 17164)
-- Name: class_subjects class_subjects_class_id_class_subject_id_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.class_subjects
    ADD CONSTRAINT class_subjects_class_id_class_subject_id_key UNIQUE (class_id, class_subject_id);


--
-- TOC entry 6913 (class 2606 OID 17162)
-- Name: class_subjects class_subjects_class_id_subject_id_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.class_subjects
    ADD CONSTRAINT class_subjects_class_id_subject_id_key UNIQUE (class_id, subject_id);


--
-- TOC entry 6915 (class 2606 OID 17160)
-- Name: class_subjects class_subjects_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.class_subjects
    ADD CONSTRAINT class_subjects_pkey PRIMARY KEY (class_subject_id);


--
-- TOC entry 6887 (class 2606 OID 17015)
-- Name: classes classes_board_version_id_class_number_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.classes
    ADD CONSTRAINT classes_board_version_id_class_number_key UNIQUE (board_version_id, class_number);


--
-- TOC entry 6889 (class 2606 OID 17013)
-- Name: classes classes_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.classes
    ADD CONSTRAINT classes_pkey PRIMARY KEY (class_id);


--
-- TOC entry 6946 (class 2606 OID 17368)
-- Name: learning_outcomes learning_outcomes_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.learning_outcomes
    ADD CONSTRAINT learning_outcomes_pkey PRIMARY KEY (learning_outcome_id);


--
-- TOC entry 6948 (class 2606 OID 17370)
-- Name: learning_outcomes learning_outcomes_topic_id_outcome_code_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.learning_outcomes
    ADD CONSTRAINT learning_outcomes_topic_id_outcome_code_key UNIQUE (topic_id, outcome_code);


--
-- TOC entry 6899 (class 2606 OID 17069)
-- Name: sections sections_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.sections
    ADD CONSTRAINT sections_pkey PRIMARY KEY (section_id);


--
-- TOC entry 6901 (class 2606 OID 17071)
-- Name: sections sections_school_id_campus_id_academic_year_id_class_id_stre_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.sections
    ADD CONSTRAINT sections_school_id_campus_id_academic_year_id_class_id_stre_key UNIQUE NULLS NOT DISTINCT (school_id, campus_id, academic_year_id, class_id, stream_id, section_name);


--
-- TOC entry 6917 (class 2606 OID 17195)
-- Name: stream_subjects stream_subjects_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.stream_subjects
    ADD CONSTRAINT stream_subjects_pkey PRIMARY KEY (stream_subject_id);


--
-- TOC entry 6919 (class 2606 OID 17197)
-- Name: stream_subjects stream_subjects_stream_id_class_subject_id_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.stream_subjects
    ADD CONSTRAINT stream_subjects_stream_id_class_subject_id_key UNIQUE (stream_id, class_subject_id);


--
-- TOC entry 6893 (class 2606 OID 17038)
-- Name: streams streams_class_id_stream_code_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.streams
    ADD CONSTRAINT streams_class_id_stream_code_key UNIQUE (class_id, stream_code);


--
-- TOC entry 6895 (class 2606 OID 17040)
-- Name: streams streams_class_id_stream_id_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.streams
    ADD CONSTRAINT streams_class_id_stream_id_key UNIQUE (class_id, stream_id);


--
-- TOC entry 6897 (class 2606 OID 17036)
-- Name: streams streams_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.streams
    ADD CONSTRAINT streams_pkey PRIMARY KEY (stream_id);


--
-- TOC entry 6905 (class 2606 OID 17132)
-- Name: subjects subjects_board_version_id_subject_code_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.subjects
    ADD CONSTRAINT subjects_board_version_id_subject_code_key UNIQUE (board_version_id, subject_code);


--
-- TOC entry 6907 (class 2606 OID 17134)
-- Name: subjects subjects_board_version_id_subject_id_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.subjects
    ADD CONSTRAINT subjects_board_version_id_subject_id_key UNIQUE (board_version_id, subject_id);


--
-- TOC entry 6909 (class 2606 OID 17130)
-- Name: subjects subjects_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.subjects
    ADD CONSTRAINT subjects_pkey PRIMARY KEY (subject_id);


--
-- TOC entry 6921 (class 2606 OID 17231)
-- Name: syllabus_versions syllabus_versions_class_subject_id_version_number_language__key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.syllabus_versions
    ADD CONSTRAINT syllabus_versions_class_subject_id_version_number_language__key UNIQUE (class_subject_id, version_number, language_code);


--
-- TOC entry 6923 (class 2606 OID 17229)
-- Name: syllabus_versions syllabus_versions_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.syllabus_versions
    ADD CONSTRAINT syllabus_versions_pkey PRIMARY KEY (syllabus_version_id);


--
-- TOC entry 6940 (class 2606 OID 17338)
-- Name: topics topics_chapter_id_topic_number_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.topics
    ADD CONSTRAINT topics_chapter_id_topic_number_key UNIQUE (chapter_id, topic_number);


--
-- TOC entry 6942 (class 2606 OID 17336)
-- Name: topics topics_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.topics
    ADD CONSTRAINT topics_pkey PRIMARY KEY (topic_id);


--
-- TOC entry 6925 (class 2606 OID 17267)
-- Name: units units_pkey; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.units
    ADD CONSTRAINT units_pkey PRIMARY KEY (unit_id);


--
-- TOC entry 6927 (class 2606 OID 17271)
-- Name: units units_syllabus_version_id_unit_id_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.units
    ADD CONSTRAINT units_syllabus_version_id_unit_id_key UNIQUE (syllabus_version_id, unit_id);


--
-- TOC entry 6929 (class 2606 OID 17269)
-- Name: units units_syllabus_version_id_unit_number_key; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.units
    ADD CONSTRAINT units_syllabus_version_id_unit_number_key UNIQUE (syllabus_version_id, unit_number);


--
-- TOC entry 6870 (class 2606 OID 17050)
-- Name: academic_years uq_academic_year_school; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.academic_years
    ADD CONSTRAINT uq_academic_year_school UNIQUE (school_id, academic_year_id);


--
-- TOC entry 6937 (class 2606 OID 18045)
-- Name: chapters uq_chapter_syllabus; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.chapters
    ADD CONSTRAINT uq_chapter_syllabus UNIQUE (syllabus_version_id, chapter_id);


--
-- TOC entry 6891 (class 2606 OID 17141)
-- Name: classes uq_class_board_version; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.classes
    ADD CONSTRAINT uq_class_board_version UNIQUE (board_version_id, class_id);


--
-- TOC entry 6903 (class 2606 OID 18790)
-- Name: sections uq_section_school_year; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.sections
    ADD CONSTRAINT uq_section_school_year UNIQUE (school_id, academic_year_id, section_id);


--
-- TOC entry 6944 (class 2606 OID 18047)
-- Name: topics uq_topic_chapter; Type: CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.topics
    ADD CONSTRAINT uq_topic_chapter UNIQUE (chapter_id, topic_id);


--
-- TOC entry 7266 (class 2606 OID 19800)
-- Name: ai_content_reviews ai_content_reviews_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_content_reviews
    ADD CONSTRAINT ai_content_reviews_pkey PRIMARY KEY (ai_review_id);


--
-- TOC entry 7253 (class 2606 OID 19690)
-- Name: ai_models ai_models_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_models
    ADD CONSTRAINT ai_models_pkey PRIMARY KEY (model_id);


--
-- TOC entry 7255 (class 2606 OID 19692)
-- Name: ai_models ai_models_provider_name_model_name_key; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_models
    ADD CONSTRAINT ai_models_provider_name_model_name_key UNIQUE (provider_name, model_name);


--
-- TOC entry 7276 (class 2606 OID 19903)
-- Name: ai_tutor_messages ai_tutor_messages_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_tutor_messages
    ADD CONSTRAINT ai_tutor_messages_pkey PRIMARY KEY (tutor_message_id);


--
-- TOC entry 7273 (class 2606 OID 19874)
-- Name: ai_tutor_sessions ai_tutor_sessions_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_tutor_sessions
    ADD CONSTRAINT ai_tutor_sessions_pkey PRIMARY KEY (tutor_session_id);


--
-- TOC entry 7268 (class 2606 OID 19824)
-- Name: ai_usage_logs ai_usage_logs_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_usage_logs
    ADD CONSTRAINT ai_usage_logs_pkey PRIMARY KEY (usage_log_id);


--
-- TOC entry 7450 (class 2606 OID 21292)
-- Name: document_extractions document_extractions_document_id_extraction_id_key; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.document_extractions
    ADD CONSTRAINT document_extractions_document_id_extraction_id_key UNIQUE (document_id, extraction_id);


--
-- TOC entry 7452 (class 2606 OID 21290)
-- Name: document_extractions document_extractions_document_id_extraction_version_key; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.document_extractions
    ADD CONSTRAINT document_extractions_document_id_extraction_version_key UNIQUE (document_id, extraction_version);


--
-- TOC entry 7454 (class 2606 OID 21288)
-- Name: document_extractions document_extractions_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.document_extractions
    ADD CONSTRAINT document_extractions_pkey PRIMARY KEY (extraction_id);


--
-- TOC entry 7264 (class 2606 OID 19774)
-- Name: generated_contents generated_contents_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.generated_contents
    ADD CONSTRAINT generated_contents_pkey PRIMARY KEY (generated_content_id);


--
-- TOC entry 7261 (class 2606 OID 19730)
-- Name: generation_requests generation_requests_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.generation_requests
    ADD CONSTRAINT generation_requests_pkey PRIMARY KEY (generation_request_id);


--
-- TOC entry 7257 (class 2606 OID 19708)
-- Name: prompt_templates prompt_templates_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.prompt_templates
    ADD CONSTRAINT prompt_templates_pkey PRIMARY KEY (prompt_template_id);


--
-- TOC entry 7259 (class 2606 OID 19710)
-- Name: prompt_templates prompt_templates_template_name_version_number_key; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.prompt_templates
    ADD CONSTRAINT prompt_templates_template_name_version_number_key UNIQUE (template_name, version_number);


--
-- TOC entry 7482 (class 2606 OID 21574)
-- Name: scene_audio_tracks scene_audio_tracks_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.scene_audio_tracks
    ADD CONSTRAINT scene_audio_tracks_pkey PRIMARY KEY (audio_track_id);


--
-- TOC entry 7484 (class 2606 OID 21576)
-- Name: scene_audio_tracks scene_audio_tracks_scene_id_language_code_track_type_track__key; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.scene_audio_tracks
    ADD CONSTRAINT scene_audio_tracks_scene_id_language_code_track_type_track__key UNIQUE (scene_id, language_code, track_type, track_version);


--
-- TOC entry 7446 (class 2606 OID 21235)
-- Name: source_documents source_documents_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.source_documents
    ADD CONSTRAINT source_documents_pkey PRIMARY KEY (document_id);


--
-- TOC entry 7448 (class 2606 OID 21237)
-- Name: source_documents source_documents_tenant_id_document_id_key; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.source_documents
    ADD CONSTRAINT source_documents_tenant_id_document_id_key UNIQUE (tenant_id, document_id);


--
-- TOC entry 7271 (class 2606 OID 19849)
-- Name: student_recommendations student_recommendations_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.student_recommendations
    ADD CONSTRAINT student_recommendations_pkey PRIMARY KEY (recommendation_id);


--
-- TOC entry 7467 (class 2606 OID 21401)
-- Name: video_generation_jobs video_generation_jobs_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_generation_jobs
    ADD CONSTRAINT video_generation_jobs_pkey PRIMARY KEY (video_job_id);


--
-- TOC entry 7487 (class 2606 OID 21639)
-- Name: video_render_jobs video_render_jobs_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_render_jobs
    ADD CONSTRAINT video_render_jobs_pkey PRIMARY KEY (render_job_id);


--
-- TOC entry 7489 (class 2606 OID 21641)
-- Name: video_render_jobs video_render_jobs_video_job_id_render_version_key; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_render_jobs
    ADD CONSTRAINT video_render_jobs_video_job_id_render_version_key UNIQUE (video_job_id, render_version);


--
-- TOC entry 7477 (class 2606 OID 21526)
-- Name: video_scenes video_scenes_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_scenes
    ADD CONSTRAINT video_scenes_pkey PRIMARY KEY (scene_id);


--
-- TOC entry 7479 (class 2606 OID 21528)
-- Name: video_scenes video_scenes_script_id_scene_number_key; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_scenes
    ADD CONSTRAINT video_scenes_script_id_scene_number_key UNIQUE (script_id, scene_number);


--
-- TOC entry 7470 (class 2606 OID 21479)
-- Name: video_scripts video_scripts_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_scripts
    ADD CONSTRAINT video_scripts_pkey PRIMARY KEY (script_id);


--
-- TOC entry 7472 (class 2606 OID 21483)
-- Name: video_scripts video_scripts_video_job_id_script_id_key; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_scripts
    ADD CONSTRAINT video_scripts_video_job_id_script_id_key UNIQUE (video_job_id, script_id);


--
-- TOC entry 7474 (class 2606 OID 21481)
-- Name: video_scripts video_scripts_video_job_id_script_version_key; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_scripts
    ADD CONSTRAINT video_scripts_video_job_id_script_version_key UNIQUE (video_job_id, script_version);


--
-- TOC entry 7458 (class 2606 OID 21323)
-- Name: voice_profiles voice_profiles_pkey; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.voice_profiles
    ADD CONSTRAINT voice_profiles_pkey PRIMARY KEY (voice_profile_id);


--
-- TOC entry 7460 (class 2606 OID 21325)
-- Name: voice_profiles voice_profiles_tenant_id_provider_name_provider_voice_id_la_key; Type: CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.voice_profiles
    ADD CONSTRAINT voice_profiles_tenant_id_provider_name_provider_voice_id_la_key UNIQUE NULLS NOT DISTINCT (tenant_id, provider_name, provider_voice_id, language_code);


--
-- TOC entry 7334 (class 2606 OID 20306)
-- Name: learning_risk_flags learning_risk_flags_pkey; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.learning_risk_flags
    ADD CONSTRAINT learning_risk_flags_pkey PRIMARY KEY (risk_flag_id);


--
-- TOC entry 7336 (class 2606 OID 20324)
-- Name: report_definitions report_definitions_pkey; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.report_definitions
    ADD CONSTRAINT report_definitions_pkey PRIMARY KEY (report_definition_id);


--
-- TOC entry 7338 (class 2606 OID 20326)
-- Name: report_definitions report_definitions_report_code_key; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.report_definitions
    ADD CONSTRAINT report_definitions_report_code_key UNIQUE (report_code);


--
-- TOC entry 7340 (class 2606 OID 20339)
-- Name: report_runs report_runs_pkey; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.report_runs
    ADD CONSTRAINT report_runs_pkey PRIMARY KEY (report_run_id);


--
-- TOC entry 7325 (class 2606 OID 20260)
-- Name: student_daily_metrics student_daily_metrics_enrolment_id_metric_date_key; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.student_daily_metrics
    ADD CONSTRAINT student_daily_metrics_enrolment_id_metric_date_key UNIQUE (enrolment_id, metric_date);


--
-- TOC entry 7327 (class 2606 OID 20258)
-- Name: student_daily_metrics student_daily_metrics_pkey; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.student_daily_metrics
    ADD CONSTRAINT student_daily_metrics_pkey PRIMARY KEY (metric_id);


--
-- TOC entry 7329 (class 2606 OID 20281)
-- Name: student_subject_metrics student_subject_metrics_enrolment_id_class_subject_id_key; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.student_subject_metrics
    ADD CONSTRAINT student_subject_metrics_enrolment_id_class_subject_id_key UNIQUE (enrolment_id, class_subject_id);


--
-- TOC entry 7331 (class 2606 OID 20279)
-- Name: student_subject_metrics student_subject_metrics_pkey; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.student_subject_metrics
    ADD CONSTRAINT student_subject_metrics_pkey PRIMARY KEY (metric_id);


--
-- TOC entry 7102 (class 2606 OID 18449)
-- Name: answer_evaluations answer_evaluations_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.answer_evaluations
    ADD CONSTRAINT answer_evaluations_pkey PRIMARY KEY (evaluation_id);


--
-- TOC entry 7104 (class 2606 OID 18451)
-- Name: answer_evaluations answer_evaluations_student_answer_id_evaluation_number_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.answer_evaluations
    ADD CONSTRAINT answer_evaluations_student_answer_id_evaluation_number_key UNIQUE (student_answer_id, evaluation_number);


--
-- TOC entry 7089 (class 2606 OID 18365)
-- Name: assessment_attempts assessment_attempts_assessment_id_attempt_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_attempts
    ADD CONSTRAINT assessment_attempts_assessment_id_attempt_id_key UNIQUE (assessment_id, attempt_id);


--
-- TOC entry 7091 (class 2606 OID 18363)
-- Name: assessment_attempts assessment_attempts_assessment_id_enrolment_id_attempt_numb_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_attempts
    ADD CONSTRAINT assessment_attempts_assessment_id_enrolment_id_attempt_numb_key UNIQUE (assessment_id, enrolment_id, attempt_number);


--
-- TOC entry 7093 (class 2606 OID 18361)
-- Name: assessment_attempts assessment_attempts_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_attempts
    ADD CONSTRAINT assessment_attempts_pkey PRIMARY KEY (attempt_id);


--
-- TOC entry 7080 (class 2606 OID 18318)
-- Name: assessment_questions assessment_questions_assessment_id_assessment_question_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_questions
    ADD CONSTRAINT assessment_questions_assessment_id_assessment_question_id_key UNIQUE (assessment_id, assessment_question_id);


--
-- TOC entry 7082 (class 2606 OID 18314)
-- Name: assessment_questions assessment_questions_assessment_id_question_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_questions
    ADD CONSTRAINT assessment_questions_assessment_id_question_id_key UNIQUE (assessment_id, question_id);


--
-- TOC entry 7084 (class 2606 OID 18316)
-- Name: assessment_questions assessment_questions_assessment_id_question_order_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_questions
    ADD CONSTRAINT assessment_questions_assessment_id_question_order_key UNIQUE (assessment_id, question_order);


--
-- TOC entry 7086 (class 2606 OID 18312)
-- Name: assessment_questions assessment_questions_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_questions
    ADD CONSTRAINT assessment_questions_pkey PRIMARY KEY (assessment_question_id);


--
-- TOC entry 7107 (class 2606 OID 18498)
-- Name: assessment_results assessment_results_attempt_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_results
    ADD CONSTRAINT assessment_results_attempt_id_key UNIQUE (attempt_id);


--
-- TOC entry 7109 (class 2606 OID 18496)
-- Name: assessment_results assessment_results_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_results
    ADD CONSTRAINT assessment_results_pkey PRIMARY KEY (result_id);


--
-- TOC entry 7074 (class 2606 OID 18285)
-- Name: assessment_sections assessment_sections_assessment_id_assessment_section_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_sections
    ADD CONSTRAINT assessment_sections_assessment_id_assessment_section_id_key UNIQUE (assessment_id, assessment_section_id);


--
-- TOC entry 7076 (class 2606 OID 18283)
-- Name: assessment_sections assessment_sections_assessment_id_section_order_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_sections
    ADD CONSTRAINT assessment_sections_assessment_id_section_order_key UNIQUE (assessment_id, section_order);


--
-- TOC entry 7078 (class 2606 OID 18281)
-- Name: assessment_sections assessment_sections_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_sections
    ADD CONSTRAINT assessment_sections_pkey PRIMARY KEY (assessment_section_id);


--
-- TOC entry 7065 (class 2606 OID 18243)
-- Name: assessments assessments_assessment_id_syllabus_version_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessments
    ADD CONSTRAINT assessments_assessment_id_syllabus_version_id_key UNIQUE (assessment_id, syllabus_version_id);


--
-- TOC entry 7067 (class 2606 OID 18241)
-- Name: assessments assessments_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessments
    ADD CONSTRAINT assessments_pkey PRIMARY KEY (assessment_id);


--
-- TOC entry 7424 (class 2606 OID 21077)
-- Name: interactive_question_configs interactive_question_configs_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.interactive_question_configs
    ADD CONSTRAINT interactive_question_configs_pkey PRIMARY KEY (config_id);


--
-- TOC entry 7426 (class 2606 OID 21079)
-- Name: interactive_question_configs interactive_question_configs_question_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.interactive_question_configs
    ADD CONSTRAINT interactive_question_configs_question_id_key UNIQUE (question_id);


--
-- TOC entry 7555 (class 2606 OID 22272)
-- Name: paper_processing_jobs paper_processing_jobs_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.paper_processing_jobs
    ADD CONSTRAINT paper_processing_jobs_pkey PRIMARY KEY (processing_job_id);


--
-- TOC entry 7519 (class 2606 OID 21973)
-- Name: previous_year_papers previous_year_papers_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_papers
    ADD CONSTRAINT previous_year_papers_pkey PRIMARY KEY (paper_id);


--
-- TOC entry 7521 (class 2606 OID 21975)
-- Name: previous_year_papers previous_year_papers_tenant_id_canonical_paper_key_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_papers
    ADD CONSTRAINT previous_year_papers_tenant_id_canonical_paper_key_key UNIQUE (tenant_id, canonical_paper_key);


--
-- TOC entry 7523 (class 2606 OID 21977)
-- Name: previous_year_papers previous_year_papers_tenant_id_paper_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_papers
    ADD CONSTRAINT previous_year_papers_tenant_id_paper_id_key UNIQUE (tenant_id, paper_id);


--
-- TOC entry 7536 (class 2606 OID 22083)
-- Name: previous_year_question_mappings previous_year_question_mappin_previous_question_id_syllabus_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_question_mappings
    ADD CONSTRAINT previous_year_question_mappin_previous_question_id_syllabus_key UNIQUE NULLS NOT DISTINCT (previous_question_id, syllabus_version_id, unit_id, chapter_id, topic_id);


--
-- TOC entry 7538 (class 2606 OID 22081)
-- Name: previous_year_question_mappings previous_year_question_mappings_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_question_mappings
    ADD CONSTRAINT previous_year_question_mappings_pkey PRIMARY KEY (mapping_id);


--
-- TOC entry 7529 (class 2606 OID 22036)
-- Name: previous_year_questions previous_year_questions_paper_id_question_number_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_questions
    ADD CONSTRAINT previous_year_questions_paper_id_question_number_key UNIQUE (paper_id, question_number);


--
-- TOC entry 7531 (class 2606 OID 22034)
-- Name: previous_year_questions previous_year_questions_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_questions
    ADD CONSTRAINT previous_year_questions_pkey PRIMARY KEY (previous_question_id);


--
-- TOC entry 7056 (class 2606 OID 18173)
-- Name: question_answer_keys question_answer_keys_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_answer_keys
    ADD CONSTRAINT question_answer_keys_pkey PRIMARY KEY (answer_key_id);


--
-- TOC entry 7058 (class 2606 OID 18175)
-- Name: question_answer_keys question_answer_keys_question_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_answer_keys
    ADD CONSTRAINT question_answer_keys_question_id_key UNIQUE (question_id);


--
-- TOC entry 7037 (class 2606 OID 18026)
-- Name: question_banks question_banks_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_banks
    ADD CONSTRAINT question_banks_pkey PRIMARY KEY (question_bank_id);


--
-- TOC entry 7039 (class 2606 OID 18028)
-- Name: question_banks question_banks_question_bank_id_syllabus_version_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_banks
    ADD CONSTRAINT question_banks_question_bank_id_syllabus_version_id_key UNIQUE (question_bank_id, syllabus_version_id);


--
-- TOC entry 7549 (class 2606 OID 22226)
-- Name: question_frequency_statistics question_frequency_statistics_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_frequency_statistics
    ADD CONSTRAINT question_frequency_statistics_pkey PRIMARY KEY (frequency_id);


--
-- TOC entry 7551 (class 2606 OID 22228)
-- Name: question_frequency_statistics question_frequency_statistics_similarity_group_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_frequency_statistics
    ADD CONSTRAINT question_frequency_statistics_similarity_group_id_key UNIQUE (similarity_group_id);


--
-- TOC entry 7432 (class 2606 OID 21146)
-- Name: question_hints question_hints_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_hints
    ADD CONSTRAINT question_hints_pkey PRIMARY KEY (hint_id);


--
-- TOC entry 7434 (class 2606 OID 21148)
-- Name: question_hints question_hints_question_id_hint_number_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_hints
    ADD CONSTRAINT question_hints_question_id_hint_number_key UNIQUE (question_id, hint_number);


--
-- TOC entry 7438 (class 2606 OID 21177)
-- Name: question_interaction_events question_interaction_events_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_interaction_events
    ADD CONSTRAINT question_interaction_events_pkey PRIMARY KEY (interaction_event_id);


--
-- TOC entry 7440 (class 2606 OID 21179)
-- Name: question_interaction_events question_interaction_events_student_answer_id_event_sequenc_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_interaction_events
    ADD CONSTRAINT question_interaction_events_student_answer_id_event_sequenc_key UNIQUE (student_answer_id, event_sequence);


--
-- TOC entry 7061 (class 2606 OID 18196)
-- Name: question_learning_outcomes question_learning_outcomes_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_learning_outcomes
    ADD CONSTRAINT question_learning_outcomes_pkey PRIMARY KEY (question_learning_outcome_id);


--
-- TOC entry 7063 (class 2606 OID 18198)
-- Name: question_learning_outcomes question_learning_outcomes_question_id_learning_outcome_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_learning_outcomes
    ADD CONSTRAINT question_learning_outcomes_question_id_learning_outcome_id_key UNIQUE (question_id, learning_outcome_id);


--
-- TOC entry 7050 (class 2606 OID 18141)
-- Name: question_options question_options_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_options
    ADD CONSTRAINT question_options_pkey PRIMARY KEY (option_id);


--
-- TOC entry 7052 (class 2606 OID 18145)
-- Name: question_options question_options_question_id_display_order_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_options
    ADD CONSTRAINT question_options_question_id_display_order_key UNIQUE (question_id, display_order);


--
-- TOC entry 7054 (class 2606 OID 18143)
-- Name: question_options question_options_question_id_option_label_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_options
    ADD CONSTRAINT question_options_question_id_option_label_key UNIQUE (question_id, option_label);


--
-- TOC entry 7428 (class 2606 OID 21116)
-- Name: question_scoring_rules question_scoring_rules_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_scoring_rules
    ADD CONSTRAINT question_scoring_rules_pkey PRIMARY KEY (scoring_rule_id);


--
-- TOC entry 7430 (class 2606 OID 21118)
-- Name: question_scoring_rules question_scoring_rules_question_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_scoring_rules
    ADD CONSTRAINT question_scoring_rules_question_id_key UNIQUE (question_id);


--
-- TOC entry 7541 (class 2606 OID 22140)
-- Name: question_similarity_groups question_similarity_groups_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_similarity_groups
    ADD CONSTRAINT question_similarity_groups_pkey PRIMARY KEY (similarity_group_id);


--
-- TOC entry 7544 (class 2606 OID 22174)
-- Name: question_similarity_members question_similarity_members_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_similarity_members
    ADD CONSTRAINT question_similarity_members_pkey PRIMARY KEY (similarity_member_id);


--
-- TOC entry 7546 (class 2606 OID 22176)
-- Name: question_similarity_members question_similarity_members_similarity_group_id_previous_qu_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_similarity_members
    ADD CONSTRAINT question_similarity_members_similarity_group_id_previous_qu_key UNIQUE (similarity_group_id, previous_question_id);


--
-- TOC entry 7032 (class 2606 OID 18001)
-- Name: question_types question_types_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_types
    ADD CONSTRAINT question_types_pkey PRIMARY KEY (question_type_id);


--
-- TOC entry 7034 (class 2606 OID 18003)
-- Name: question_types question_types_type_code_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_types
    ADD CONSTRAINT question_types_type_code_key UNIQUE (type_code);


--
-- TOC entry 7046 (class 2606 OID 18080)
-- Name: questions questions_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.questions
    ADD CONSTRAINT questions_pkey PRIMARY KEY (question_id);


--
-- TOC entry 7048 (class 2606 OID 18082)
-- Name: questions questions_syllabus_version_id_question_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.questions
    ADD CONSTRAINT questions_syllabus_version_id_question_id_key UNIQUE (syllabus_version_id, question_id);


--
-- TOC entry 7098 (class 2606 OID 18405)
-- Name: student_answers student_answers_attempt_id_assessment_question_id_key; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.student_answers
    ADD CONSTRAINT student_answers_attempt_id_assessment_question_id_key UNIQUE (attempt_id, assessment_question_id);


--
-- TOC entry 7100 (class 2606 OID 18403)
-- Name: student_answers student_answers_pkey; Type: CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.student_answers
    ADD CONSTRAINT student_answers_pkey PRIMARY KEY (student_answer_id);


--
-- TOC entry 7148 (class 2606 OID 18881)
-- Name: assignment_attachments assignment_attachments_assignment_id_asset_id_key; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_attachments
    ADD CONSTRAINT assignment_attachments_assignment_id_asset_id_key UNIQUE (assignment_id, asset_id);


--
-- TOC entry 7150 (class 2606 OID 18879)
-- Name: assignment_attachments assignment_attachments_pkey; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_attachments
    ADD CONSTRAINT assignment_attachments_pkey PRIMARY KEY (attachment_id);


--
-- TOC entry 7171 (class 2606 OID 19034)
-- Name: assignment_extensions assignment_extensions_assignment_id_enrolment_id_key; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_extensions
    ADD CONSTRAINT assignment_extensions_assignment_id_enrolment_id_key UNIQUE (assignment_id, enrolment_id);


--
-- TOC entry 7173 (class 2606 OID 19032)
-- Name: assignment_extensions assignment_extensions_pkey; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_extensions
    ADD CONSTRAINT assignment_extensions_pkey PRIMARY KEY (extension_id);


--
-- TOC entry 7161 (class 2606 OID 18960)
-- Name: assignment_grades assignment_grades_pkey; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_grades
    ADD CONSTRAINT assignment_grades_pkey PRIMARY KEY (assignment_grade_id);


--
-- TOC entry 7163 (class 2606 OID 18962)
-- Name: assignment_grades assignment_grades_submission_id_key; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_grades
    ADD CONSTRAINT assignment_grades_submission_id_key UNIQUE (submission_id);


--
-- TOC entry 7165 (class 2606 OID 18987)
-- Name: assignment_rubrics assignment_rubrics_pkey; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_rubrics
    ADD CONSTRAINT assignment_rubrics_pkey PRIMARY KEY (rubric_id);


--
-- TOC entry 7152 (class 2606 OID 18911)
-- Name: assignment_submissions assignment_submissions_assignment_id_enrolment_id_attempt_n_key; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_submissions
    ADD CONSTRAINT assignment_submissions_assignment_id_enrolment_id_attempt_n_key UNIQUE (assignment_id, enrolment_id, attempt_number);


--
-- TOC entry 7154 (class 2606 OID 18909)
-- Name: assignment_submissions assignment_submissions_pkey; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_submissions
    ADD CONSTRAINT assignment_submissions_pkey PRIMARY KEY (submission_id);


--
-- TOC entry 7144 (class 2606 OID 18844)
-- Name: assignments assignments_pkey; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignments
    ADD CONSTRAINT assignments_pkey PRIMARY KEY (assignment_id);


--
-- TOC entry 7167 (class 2606 OID 19005)
-- Name: rubric_scores rubric_scores_pkey; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.rubric_scores
    ADD CONSTRAINT rubric_scores_pkey PRIMARY KEY (rubric_score_id);


--
-- TOC entry 7169 (class 2606 OID 19007)
-- Name: rubric_scores rubric_scores_rubric_id_submission_id_key; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.rubric_scores
    ADD CONSTRAINT rubric_scores_rubric_id_submission_id_key UNIQUE (rubric_id, submission_id);


--
-- TOC entry 7157 (class 2606 OID 18931)
-- Name: submission_attachments submission_attachments_pkey; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.submission_attachments
    ADD CONSTRAINT submission_attachments_pkey PRIMARY KEY (submission_attachment_id);


--
-- TOC entry 7159 (class 2606 OID 18933)
-- Name: submission_attachments submission_attachments_submission_id_asset_id_key; Type: CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.submission_attachments
    ADD CONSTRAINT submission_attachments_submission_id_asset_id_key UNIQUE (submission_id, asset_id);


--
-- TOC entry 7185 (class 2606 OID 19163)
-- Name: attendance_corrections attendance_corrections_pkey; Type: CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_corrections
    ADD CONSTRAINT attendance_corrections_pkey PRIMARY KEY (correction_id);


--
-- TOC entry 7178 (class 2606 OID 19104)
-- Name: attendance_records attendance_records_attendance_session_id_enrolment_id_key; Type: CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_records
    ADD CONSTRAINT attendance_records_attendance_session_id_enrolment_id_key UNIQUE (attendance_session_id, enrolment_id);


--
-- TOC entry 7180 (class 2606 OID 19102)
-- Name: attendance_records attendance_records_pkey; Type: CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_records
    ADD CONSTRAINT attendance_records_pkey PRIMARY KEY (attendance_record_id);


--
-- TOC entry 7175 (class 2606 OID 19068)
-- Name: attendance_sessions attendance_sessions_pkey; Type: CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_sessions
    ADD CONSTRAINT attendance_sessions_pkey PRIMARY KEY (attendance_session_id);


--
-- TOC entry 7183 (class 2606 OID 19133)
-- Name: leave_requests leave_requests_pkey; Type: CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.leave_requests
    ADD CONSTRAINT leave_requests_pkey PRIMARY KEY (leave_request_id);


--
-- TOC entry 7187 (class 2606 OID 19185)
-- Name: school_holidays school_holidays_pkey; Type: CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.school_holidays
    ADD CONSTRAINT school_holidays_pkey PRIMARY KEY (holiday_id);


--
-- TOC entry 7189 (class 2606 OID 19187)
-- Name: school_holidays school_holidays_school_id_holiday_date_key; Type: CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.school_holidays
    ADD CONSTRAINT school_holidays_school_id_holiday_date_key UNIQUE (school_id, holiday_date);


--
-- TOC entry 7342 (class 2606 OID 20391)
-- Name: activity_logs activity_logs_pkey; Type: CONSTRAINT; Schema: audit; Owner: -
--

ALTER TABLE ONLY audit.activity_logs
    ADD CONSTRAINT activity_logs_pkey PRIMARY KEY (activity_log_id);


--
-- TOC entry 7354 (class 2606 OID 20462)
-- Name: data_access_logs data_access_logs_pkey; Type: CONSTRAINT; Schema: audit; Owner: -
--

ALTER TABLE ONLY audit.data_access_logs
    ADD CONSTRAINT data_access_logs_pkey PRIMARY KEY (access_log_id);


--
-- TOC entry 7345 (class 2606 OID 20415)
-- Name: database_change_logs database_change_logs_pkey; Type: CONSTRAINT; Schema: audit; Owner: -
--

ALTER TABLE ONLY audit.database_change_logs
    ADD CONSTRAINT database_change_logs_pkey PRIMARY KEY (change_log_id);


--
-- TOC entry 7349 (class 2606 OID 20427)
-- Name: login_attempts login_attempts_pkey; Type: CONSTRAINT; Schema: audit; Owner: -
--

ALTER TABLE ONLY audit.login_attempts
    ADD CONSTRAINT login_attempts_pkey PRIMARY KEY (login_attempt_id);


--
-- TOC entry 7352 (class 2606 OID 20445)
-- Name: security_events security_events_pkey; Type: CONSTRAINT; Schema: audit; Owner: -
--

ALTER TABLE ONLY audit.security_events
    ADD CONSTRAINT security_events_pkey PRIMARY KEY (security_event_id);


--
-- TOC entry 7356 (class 2606 OID 20478)
-- Name: system_error_logs system_error_logs_pkey; Type: CONSTRAINT; Schema: audit; Owner: -
--

ALTER TABLE ONLY audit.system_error_logs
    ADD CONSTRAINT system_error_logs_pkey PRIMARY KEY (error_log_id);


--
-- TOC entry 7307 (class 2606 OID 20155)
-- Name: invoice_items invoice_items_pkey; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.invoice_items
    ADD CONSTRAINT invoice_items_pkey PRIMARY KEY (invoice_item_id);


--
-- TOC entry 7303 (class 2606 OID 20128)
-- Name: invoices invoices_invoice_number_key; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.invoices
    ADD CONSTRAINT invoices_invoice_number_key UNIQUE (invoice_number);


--
-- TOC entry 7305 (class 2606 OID 20126)
-- Name: invoices invoices_pkey; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (invoice_id);


--
-- TOC entry 7320 (class 2606 OID 20237)
-- Name: payment_webhook_events payment_webhook_events_pkey; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.payment_webhook_events
    ADD CONSTRAINT payment_webhook_events_pkey PRIMARY KEY (webhook_event_id);


--
-- TOC entry 7322 (class 2606 OID 20239)
-- Name: payment_webhook_events payment_webhook_events_provider_name_provider_event_id_key; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.payment_webhook_events
    ADD CONSTRAINT payment_webhook_events_provider_name_provider_event_id_key UNIQUE (provider_name, provider_event_id);


--
-- TOC entry 7310 (class 2606 OID 20176)
-- Name: payments payments_payment_provider_transaction_reference_key; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.payments
    ADD CONSTRAINT payments_payment_provider_transaction_reference_key UNIQUE (payment_provider, transaction_reference);


--
-- TOC entry 7312 (class 2606 OID 20174)
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (payment_id);


--
-- TOC entry 7295 (class 2606 OID 20065)
-- Name: plan_features plan_features_pkey; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.plan_features
    ADD CONSTRAINT plan_features_pkey PRIMARY KEY (plan_feature_id);


--
-- TOC entry 7297 (class 2606 OID 20067)
-- Name: plan_features plan_features_plan_id_feature_code_key; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.plan_features
    ADD CONSTRAINT plan_features_plan_id_feature_code_key UNIQUE (plan_id, feature_code);


--
-- TOC entry 7314 (class 2606 OID 20197)
-- Name: refunds refunds_pkey; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.refunds
    ADD CONSTRAINT refunds_pkey PRIMARY KEY (refund_id);


--
-- TOC entry 7291 (class 2606 OID 20052)
-- Name: subscription_plans subscription_plans_pkey; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.subscription_plans
    ADD CONSTRAINT subscription_plans_pkey PRIMARY KEY (plan_id);


--
-- TOC entry 7293 (class 2606 OID 20054)
-- Name: subscription_plans subscription_plans_plan_code_key; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.subscription_plans
    ADD CONSTRAINT subscription_plans_plan_code_key UNIQUE (plan_code);


--
-- TOC entry 7300 (class 2606 OID 20090)
-- Name: subscriptions subscriptions_pkey; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (subscription_id);


--
-- TOC entry 7316 (class 2606 OID 20215)
-- Name: usage_records usage_records_pkey; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.usage_records
    ADD CONSTRAINT usage_records_pkey PRIMARY KEY (usage_record_id);


--
-- TOC entry 7318 (class 2606 OID 20217)
-- Name: usage_records usage_records_tenant_id_feature_code_usage_date_key; Type: CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.usage_records
    ADD CONSTRAINT usage_records_tenant_id_feature_code_usage_date_key UNIQUE (tenant_id, feature_code, usage_date);


--
-- TOC entry 7224 (class 2606 OID 19458)
-- Name: announcement_targets announcement_targets_pkey; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.announcement_targets
    ADD CONSTRAINT announcement_targets_pkey PRIMARY KEY (target_id);


--
-- TOC entry 7222 (class 2606 OID 19439)
-- Name: announcements announcements_pkey; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.announcements
    ADD CONSTRAINT announcements_pkey PRIMARY KEY (announcement_id);


--
-- TOC entry 7235 (class 2606 OID 19551)
-- Name: conversation_members conversation_members_conversation_id_user_id_key; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.conversation_members
    ADD CONSTRAINT conversation_members_conversation_id_user_id_key UNIQUE (conversation_id, user_id);


--
-- TOC entry 7237 (class 2606 OID 19549)
-- Name: conversation_members conversation_members_pkey; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.conversation_members
    ADD CONSTRAINT conversation_members_pkey PRIMARY KEY (member_id);


--
-- TOC entry 7233 (class 2606 OID 19529)
-- Name: conversations conversations_pkey; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.conversations
    ADD CONSTRAINT conversations_pkey PRIMARY KEY (conversation_id);


--
-- TOC entry 7242 (class 2606 OID 19596)
-- Name: message_receipts message_receipts_message_id_user_id_key; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.message_receipts
    ADD CONSTRAINT message_receipts_message_id_user_id_key UNIQUE (message_id, user_id);


--
-- TOC entry 7244 (class 2606 OID 19594)
-- Name: message_receipts message_receipts_pkey; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.message_receipts
    ADD CONSTRAINT message_receipts_pkey PRIMARY KEY (receipt_id);


--
-- TOC entry 7240 (class 2606 OID 19575)
-- Name: messages messages_pkey; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (message_id);


--
-- TOC entry 7246 (class 2606 OID 19621)
-- Name: notification_deliveries notification_deliveries_pkey; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.notification_deliveries
    ADD CONSTRAINT notification_deliveries_pkey PRIMARY KEY (delivery_id);


--
-- TOC entry 7229 (class 2606 OID 19511)
-- Name: notification_preferences notification_preferences_pkey; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.notification_preferences
    ADD CONSTRAINT notification_preferences_pkey PRIMARY KEY (preference_id);


--
-- TOC entry 7231 (class 2606 OID 19513)
-- Name: notification_preferences notification_preferences_user_id_key; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.notification_preferences
    ADD CONSTRAINT notification_preferences_user_id_key UNIQUE (user_id);


--
-- TOC entry 7227 (class 2606 OID 19493)
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (notification_id);


--
-- TOC entry 7251 (class 2606 OID 19665)
-- Name: support_ticket_replies support_ticket_replies_pkey; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.support_ticket_replies
    ADD CONSTRAINT support_ticket_replies_pkey PRIMARY KEY (reply_id);


--
-- TOC entry 7249 (class 2606 OID 19642)
-- Name: support_tickets support_tickets_pkey; Type: CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.support_tickets
    ADD CONSTRAINT support_tickets_pkey PRIMARY KEY (ticket_id);


--
-- TOC entry 7372 (class 2606 OID 20695)
-- Name: adventure_checkpoints adventure_checkpoints_assessment_id_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_checkpoints
    ADD CONSTRAINT adventure_checkpoints_assessment_id_key UNIQUE (assessment_id);


--
-- TOC entry 7374 (class 2606 OID 20693)
-- Name: adventure_checkpoints adventure_checkpoints_path_id_checkpoint_order_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_checkpoints
    ADD CONSTRAINT adventure_checkpoints_path_id_checkpoint_order_key UNIQUE (path_id, checkpoint_order);


--
-- TOC entry 7376 (class 2606 OID 20691)
-- Name: adventure_checkpoints adventure_checkpoints_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_checkpoints
    ADD CONSTRAINT adventure_checkpoints_pkey PRIMARY KEY (checkpoint_id);


--
-- TOC entry 7361 (class 2606 OID 20628)
-- Name: adventure_maps adventure_maps_adventure_id_map_version_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_maps
    ADD CONSTRAINT adventure_maps_adventure_id_map_version_key UNIQUE (adventure_id, map_version);


--
-- TOC entry 7363 (class 2606 OID 20626)
-- Name: adventure_maps adventure_maps_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_maps
    ADD CONSTRAINT adventure_maps_pkey PRIMARY KEY (map_id);


--
-- TOC entry 7365 (class 2606 OID 20660)
-- Name: adventure_paths adventure_paths_adventure_id_path_order_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_paths
    ADD CONSTRAINT adventure_paths_adventure_id_path_order_key UNIQUE (adventure_id, path_order);


--
-- TOC entry 7367 (class 2606 OID 20658)
-- Name: adventure_paths adventure_paths_adventure_id_unit_id_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_paths
    ADD CONSTRAINT adventure_paths_adventure_id_unit_id_key UNIQUE (adventure_id, unit_id);


--
-- TOC entry 7369 (class 2606 OID 20656)
-- Name: adventure_paths adventure_paths_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_paths
    ADD CONSTRAINT adventure_paths_pkey PRIMARY KEY (path_id);


--
-- TOC entry 7358 (class 2606 OID 20603)
-- Name: adventures adventures_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventures
    ADD CONSTRAINT adventures_pkey PRIMARY KEY (adventure_id);


--
-- TOC entry 7408 (class 2606 OID 20887)
-- Name: badges badges_adventure_id_badge_code_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.badges
    ADD CONSTRAINT badges_adventure_id_badge_code_key UNIQUE (adventure_id, badge_code);


--
-- TOC entry 7410 (class 2606 OID 20885)
-- Name: badges badges_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.badges
    ADD CONSTRAINT badges_pkey PRIMARY KEY (badge_id);


--
-- TOC entry 7420 (class 2606 OID 20943)
-- Name: student_adventure_progress student_adventure_progress_enrolment_id_adventure_id_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_adventure_progress
    ADD CONSTRAINT student_adventure_progress_enrolment_id_adventure_id_key UNIQUE (enrolment_id, adventure_id);


--
-- TOC entry 7422 (class 2606 OID 20941)
-- Name: student_adventure_progress student_adventure_progress_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_adventure_progress
    ADD CONSTRAINT student_adventure_progress_pkey PRIMARY KEY (adventure_progress_id);


--
-- TOC entry 7415 (class 2606 OID 20911)
-- Name: student_badges student_badges_enrolment_id_badge_id_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_badges
    ADD CONSTRAINT student_badges_enrolment_id_badge_id_key UNIQUE (enrolment_id, badge_id);


--
-- TOC entry 7417 (class 2606 OID 20909)
-- Name: student_badges student_badges_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_badges
    ADD CONSTRAINT student_badges_pkey PRIMARY KEY (student_badge_id);


--
-- TOC entry 7383 (class 2606 OID 20735)
-- Name: student_checkpoint_progress student_checkpoint_progress_enrolment_id_checkpoint_id_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_checkpoint_progress
    ADD CONSTRAINT student_checkpoint_progress_enrolment_id_checkpoint_id_key UNIQUE (enrolment_id, checkpoint_id);


--
-- TOC entry 7385 (class 2606 OID 20733)
-- Name: student_checkpoint_progress student_checkpoint_progress_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_checkpoint_progress
    ADD CONSTRAINT student_checkpoint_progress_pkey PRIMARY KEY (checkpoint_progress_id);


--
-- TOC entry 7393 (class 2606 OID 20789)
-- Name: student_collected_keys student_collected_keys_enrolment_id_key_id_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_collected_keys
    ADD CONSTRAINT student_collected_keys_enrolment_id_key_id_key UNIQUE (enrolment_id, key_id);


--
-- TOC entry 7395 (class 2606 OID 20787)
-- Name: student_collected_keys student_collected_keys_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_collected_keys
    ADD CONSTRAINT student_collected_keys_pkey PRIMARY KEY (collected_key_id);


--
-- TOC entry 7404 (class 2606 OID 20853)
-- Name: student_gate_access student_gate_access_enrolment_id_gate_id_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_gate_access
    ADD CONSTRAINT student_gate_access_enrolment_id_gate_id_key UNIQUE (enrolment_id, gate_id);


--
-- TOC entry 7406 (class 2606 OID 20851)
-- Name: student_gate_access student_gate_access_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_gate_access
    ADD CONSTRAINT student_gate_access_pkey PRIMARY KEY (gate_access_id);


--
-- TOC entry 7397 (class 2606 OID 20821)
-- Name: treasure_gates treasure_gates_adventure_id_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.treasure_gates
    ADD CONSTRAINT treasure_gates_adventure_id_key UNIQUE (adventure_id);


--
-- TOC entry 7399 (class 2606 OID 20823)
-- Name: treasure_gates treasure_gates_final_assessment_id_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.treasure_gates
    ADD CONSTRAINT treasure_gates_final_assessment_id_key UNIQUE (final_assessment_id);


--
-- TOC entry 7401 (class 2606 OID 20819)
-- Name: treasure_gates treasure_gates_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.treasure_gates
    ADD CONSTRAINT treasure_gates_pkey PRIMARY KEY (gate_id);


--
-- TOC entry 7387 (class 2606 OID 20765)
-- Name: unit_keys unit_keys_path_id_key; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.unit_keys
    ADD CONSTRAINT unit_keys_path_id_key UNIQUE (path_id);


--
-- TOC entry 7389 (class 2606 OID 20763)
-- Name: unit_keys unit_keys_pkey; Type: CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.unit_keys
    ADD CONSTRAINT unit_keys_pkey PRIMARY KEY (key_id);


--
-- TOC entry 6839 (class 2606 OID 16787)
-- Name: permissions permissions_permission_code_key; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.permissions
    ADD CONSTRAINT permissions_permission_code_key UNIQUE (permission_code);


--
-- TOC entry 6841 (class 2606 OID 16785)
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (permission_id);


--
-- TOC entry 6843 (class 2606 OID 16796)
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_permission_id);


--
-- TOC entry 6845 (class 2606 OID 16798)
-- Name: role_permissions role_permissions_role_id_permission_id_key; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.role_permissions
    ADD CONSTRAINT role_permissions_role_id_permission_id_key UNIQUE (role_id, permission_id);


--
-- TOC entry 6835 (class 2606 OID 16773)
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (role_id);


--
-- TOC entry 6837 (class 2606 OID 16775)
-- Name: roles roles_role_name_key; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.roles
    ADD CONSTRAINT roles_role_name_key UNIQUE (role_name);


--
-- TOC entry 6851 (class 2606 OID 16845)
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (session_id);


--
-- TOC entry 6853 (class 2606 OID 16847)
-- Name: sessions sessions_token_hash_key; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.sessions
    ADD CONSTRAINT sessions_token_hash_key UNIQUE (token_hash);


--
-- TOC entry 6824 (class 2606 OID 16734)
-- Name: tenants tenants_pkey; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.tenants
    ADD CONSTRAINT tenants_pkey PRIMARY KEY (tenant_id);


--
-- TOC entry 6826 (class 2606 OID 16736)
-- Name: tenants tenants_tenant_code_key; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.tenants
    ADD CONSTRAINT tenants_tenant_code_key UNIQUE (tenant_code);


--
-- TOC entry 6847 (class 2606 OID 16820)
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (user_role_id);


--
-- TOC entry 6849 (class 2606 OID 16822)
-- Name: user_roles user_roles_user_id_role_id_scope_type_scope_id_key; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.user_roles
    ADD CONSTRAINT user_roles_user_id_role_id_scope_type_scope_id_key UNIQUE (user_id, role_id, scope_type, scope_id);


--
-- TOC entry 6829 (class 2606 OID 16755)
-- Name: users users_email_key; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- TOC entry 6831 (class 2606 OID 16757)
-- Name: users users_phone_key; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.users
    ADD CONSTRAINT users_phone_key UNIQUE (phone);


--
-- TOC entry 6833 (class 2606 OID 16753)
-- Name: users users_pkey; Type: CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (user_id);


--
-- TOC entry 7015 (class 2606 OID 17862)
-- Name: bookmarks bookmarks_enrolment_id_content_id_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.bookmarks
    ADD CONSTRAINT bookmarks_enrolment_id_content_id_key UNIQUE (enrolment_id, content_id);


--
-- TOC entry 7017 (class 2606 OID 17860)
-- Name: bookmarks bookmarks_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.bookmarks
    ADD CONSTRAINT bookmarks_pkey PRIMARY KEY (bookmark_id);


--
-- TOC entry 6955 (class 2606 OID 17435)
-- Name: content_assets content_assets_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_assets
    ADD CONSTRAINT content_assets_pkey PRIMARY KEY (asset_id);


--
-- TOC entry 6957 (class 2606 OID 17437)
-- Name: content_assets content_assets_storage_provider_storage_path_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_assets
    ADD CONSTRAINT content_assets_storage_provider_storage_path_key UNIQUE (storage_provider, storage_path);


--
-- TOC entry 6977 (class 2606 OID 17583)
-- Name: content_reviews content_reviews_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_reviews
    ADD CONSTRAINT content_reviews_pkey PRIMARY KEY (review_id);


--
-- TOC entry 6972 (class 2606 OID 17544)
-- Name: content_translations content_translations_content_version_id_language_code_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_translations
    ADD CONSTRAINT content_translations_content_version_id_language_code_key UNIQUE (content_version_id, language_code);


--
-- TOC entry 6974 (class 2606 OID 17542)
-- Name: content_translations content_translations_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_translations
    ADD CONSTRAINT content_translations_pkey PRIMARY KEY (translation_id);


--
-- TOC entry 6965 (class 2606 OID 17504)
-- Name: content_versions content_versions_content_id_version_number_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_versions
    ADD CONSTRAINT content_versions_content_id_version_number_key UNIQUE (content_id, version_number);


--
-- TOC entry 6967 (class 2606 OID 17502)
-- Name: content_versions content_versions_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_versions
    ADD CONSTRAINT content_versions_pkey PRIMARY KEY (content_version_id);


--
-- TOC entry 7030 (class 2606 OID 17956)
-- Name: learning_activity_logs learning_activity_logs_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.learning_activity_logs
    ADD CONSTRAINT learning_activity_logs_pkey PRIMARY KEY (activity_id);


--
-- TOC entry 6961 (class 2606 OID 17468)
-- Name: lesson_contents lesson_contents_lesson_id_display_order_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.lesson_contents
    ADD CONSTRAINT lesson_contents_lesson_id_display_order_key UNIQUE (lesson_id, display_order);


--
-- TOC entry 6963 (class 2606 OID 17466)
-- Name: lesson_contents lesson_contents_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.lesson_contents
    ADD CONSTRAINT lesson_contents_pkey PRIMARY KEY (content_id);


--
-- TOC entry 6951 (class 2606 OID 17402)
-- Name: lessons lessons_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.lessons
    ADD CONSTRAINT lessons_pkey PRIMARY KEY (lesson_id);


--
-- TOC entry 6953 (class 2606 OID 17404)
-- Name: lessons lessons_topic_id_lesson_number_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.lessons
    ADD CONSTRAINT lessons_topic_id_lesson_number_key UNIQUE (topic_id, lesson_number);


--
-- TOC entry 7508 (class 2606 OID 21869)
-- Name: revision_flashcards revision_flashcards_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_flashcards
    ADD CONSTRAINT revision_flashcards_pkey PRIMARY KEY (flashcard_id);


--
-- TOC entry 7510 (class 2606 OID 21871)
-- Name: revision_flashcards revision_flashcards_summary_version_id_display_order_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_flashcards
    ADD CONSTRAINT revision_flashcards_summary_version_id_display_order_key UNIQUE (summary_version_id, display_order);


--
-- TOC entry 7026 (class 2606 OID 17924)
-- Name: revision_history revision_history_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_history
    ADD CONSTRAINT revision_history_pkey PRIMARY KEY (revision_id);


--
-- TOC entry 7504 (class 2606 OID 21830)
-- Name: revision_key_points revision_key_points_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_key_points
    ADD CONSTRAINT revision_key_points_pkey PRIMARY KEY (key_point_id);


--
-- TOC entry 7506 (class 2606 OID 21832)
-- Name: revision_key_points revision_key_points_summary_version_id_display_order_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_key_points
    ADD CONSTRAINT revision_key_points_summary_version_id_display_order_key UNIQUE (summary_version_id, display_order);


--
-- TOC entry 7497 (class 2606 OID 21721)
-- Name: revision_summaries revision_summaries_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summaries
    ADD CONSTRAINT revision_summaries_pkey PRIMARY KEY (summary_id);


--
-- TOC entry 7499 (class 2606 OID 21781)
-- Name: revision_summary_versions revision_summary_versions_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summary_versions
    ADD CONSTRAINT revision_summary_versions_pkey PRIMARY KEY (summary_version_id);


--
-- TOC entry 7501 (class 2606 OID 21783)
-- Name: revision_summary_versions revision_summary_versions_summary_id_version_number_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summary_versions
    ADD CONSTRAINT revision_summary_versions_summary_id_version_number_key UNIQUE (summary_id, version_number);


--
-- TOC entry 7002 (class 2606 OID 17763)
-- Name: student_chapter_progress student_chapter_progress_enrolment_id_chapter_id_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_chapter_progress
    ADD CONSTRAINT student_chapter_progress_enrolment_id_chapter_id_key UNIQUE (enrolment_id, chapter_id);


--
-- TOC entry 7004 (class 2606 OID 17761)
-- Name: student_chapter_progress student_chapter_progress_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_chapter_progress
    ADD CONSTRAINT student_chapter_progress_pkey PRIMARY KEY (chapter_progress_id);


--
-- TOC entry 6992 (class 2606 OID 17699)
-- Name: student_lesson_progress student_lesson_progress_enrolment_id_lesson_id_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_lesson_progress
    ADD CONSTRAINT student_lesson_progress_enrolment_id_lesson_id_key UNIQUE (enrolment_id, lesson_id);


--
-- TOC entry 6994 (class 2606 OID 17697)
-- Name: student_lesson_progress student_lesson_progress_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_lesson_progress
    ADD CONSTRAINT student_lesson_progress_pkey PRIMARY KEY (lesson_progress_id);


--
-- TOC entry 7022 (class 2606 OID 17891)
-- Name: student_notes student_notes_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_notes
    ADD CONSTRAINT student_notes_pkey PRIMARY KEY (note_id);


--
-- TOC entry 7514 (class 2606 OID 21919)
-- Name: student_revision_sessions student_revision_sessions_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_revision_sessions
    ADD CONSTRAINT student_revision_sessions_pkey PRIMARY KEY (revision_session_id);


--
-- TOC entry 6997 (class 2606 OID 17731)
-- Name: student_topic_progress student_topic_progress_enrolment_id_topic_id_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_topic_progress
    ADD CONSTRAINT student_topic_progress_enrolment_id_topic_id_key UNIQUE (enrolment_id, topic_id);


--
-- TOC entry 6999 (class 2606 OID 17729)
-- Name: student_topic_progress student_topic_progress_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_topic_progress
    ADD CONSTRAINT student_topic_progress_pkey PRIMARY KEY (topic_progress_id);


--
-- TOC entry 7013 (class 2606 OID 17837)
-- Name: study_sessions study_sessions_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.study_sessions
    ADD CONSTRAINT study_sessions_pkey PRIMARY KEY (study_session_id);


--
-- TOC entry 6987 (class 2606 OID 17658)
-- Name: video_captions video_captions_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_captions
    ADD CONSTRAINT video_captions_pkey PRIMARY KEY (caption_id);


--
-- TOC entry 6989 (class 2606 OID 17660)
-- Name: video_captions video_captions_video_id_language_code_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_captions
    ADD CONSTRAINT video_captions_video_id_language_code_key UNIQUE (video_id, language_code);


--
-- TOC entry 7278 (class 2606 OID 19921)
-- Name: video_chapters video_chapters_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_chapters
    ADD CONSTRAINT video_chapters_pkey PRIMARY KEY (video_chapter_id);


--
-- TOC entry 7287 (class 2606 OID 20010)
-- Name: video_feedback video_feedback_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_feedback
    ADD CONSTRAINT video_feedback_pkey PRIMARY KEY (video_feedback_id);


--
-- TOC entry 7289 (class 2606 OID 20012)
-- Name: video_feedback video_feedback_video_id_enrolment_id_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_feedback
    ADD CONSTRAINT video_feedback_video_id_enrolment_id_key UNIQUE (video_id, enrolment_id);


--
-- TOC entry 7282 (class 2606 OID 19963)
-- Name: video_interaction_responses video_interaction_responses_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_interaction_responses
    ADD CONSTRAINT video_interaction_responses_pkey PRIMARY KEY (response_id);


--
-- TOC entry 7280 (class 2606 OID 19941)
-- Name: video_interactions video_interactions_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_interactions
    ADD CONSTRAINT video_interactions_pkey PRIMARY KEY (interaction_id);


--
-- TOC entry 6981 (class 2606 OID 17625)
-- Name: video_metadata video_metadata_asset_id_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_metadata
    ADD CONSTRAINT video_metadata_asset_id_key UNIQUE (asset_id);


--
-- TOC entry 6983 (class 2606 OID 17623)
-- Name: video_metadata video_metadata_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_metadata
    ADD CONSTRAINT video_metadata_pkey PRIMARY KEY (video_id);


--
-- TOC entry 7285 (class 2606 OID 19987)
-- Name: video_playback_events video_playback_events_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_playback_events
    ADD CONSTRAINT video_playback_events_pkey PRIMARY KEY (playback_event_id);


--
-- TOC entry 7557 (class 2606 OID 22377)
-- Name: video_watch_coverage video_watch_coverage_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_watch_coverage
    ADD CONSTRAINT video_watch_coverage_pkey PRIMARY KEY (enrolment_id, video_id);


--
-- TOC entry 7007 (class 2606 OID 17802)
-- Name: video_watch_history video_watch_history_enrolment_id_video_id_key; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_watch_history
    ADD CONSTRAINT video_watch_history_enrolment_id_video_id_key UNIQUE (enrolment_id, video_id);


--
-- TOC entry 7009 (class 2606 OID 17800)
-- Name: video_watch_history video_watch_history_pkey; Type: CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_watch_history
    ADD CONSTRAINT video_watch_history_pkey PRIMARY KEY (watch_history_id);


--
-- TOC entry 7117 (class 2606 OID 18579)
-- Name: chapter_prerequisites chapter_prerequisites_chapter_id_prerequisite_chapter_id_key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.chapter_prerequisites
    ADD CONSTRAINT chapter_prerequisites_chapter_id_prerequisite_chapter_id_key UNIQUE (chapter_id, prerequisite_chapter_id);


--
-- TOC entry 7119 (class 2606 OID 18577)
-- Name: chapter_prerequisites chapter_prerequisites_pkey; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.chapter_prerequisites
    ADD CONSTRAINT chapter_prerequisites_pkey PRIMARY KEY (prerequisite_id);


--
-- TOC entry 7141 (class 2606 OID 18754)
-- Name: chapter_unlock_history chapter_unlock_history_pkey; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.chapter_unlock_history
    ADD CONSTRAINT chapter_unlock_history_pkey PRIMARY KEY (history_id);


--
-- TOC entry 7136 (class 2606 OID 18708)
-- Name: faculty_overrides faculty_overrides_pkey; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.faculty_overrides
    ADD CONSTRAINT faculty_overrides_pkey PRIMARY KEY (override_id);


--
-- TOC entry 7132 (class 2606 OID 18660)
-- Name: progression_evaluations progression_evaluations_pkey; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.progression_evaluations
    ADD CONSTRAINT progression_evaluations_pkey PRIMARY KEY (progression_evaluation_id);


--
-- TOC entry 7134 (class 2606 OID 18662)
-- Name: progression_evaluations progression_evaluations_result_id_evaluation_number_key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.progression_evaluations
    ADD CONSTRAINT progression_evaluations_result_id_evaluation_number_key UNIQUE (result_id, evaluation_number);


--
-- TOC entry 7112 (class 2606 OID 18549)
-- Name: progression_policies progression_policies_pkey; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.progression_policies
    ADD CONSTRAINT progression_policies_pkey PRIMARY KEY (policy_id);


--
-- TOC entry 7114 (class 2606 OID 18551)
-- Name: progression_policies progression_policies_syllabus_version_id_policy_id_key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.progression_policies
    ADD CONSTRAINT progression_policies_syllabus_version_id_policy_id_key UNIQUE (syllabus_version_id, policy_id);


--
-- TOC entry 7124 (class 2606 OID 18611)
-- Name: student_chapter_access student_chapter_access_enrolment_id_chapter_id_key; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.student_chapter_access
    ADD CONSTRAINT student_chapter_access_enrolment_id_chapter_id_key UNIQUE (enrolment_id, chapter_id);


--
-- TOC entry 7126 (class 2606 OID 18609)
-- Name: student_chapter_access student_chapter_access_pkey; Type: CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.student_chapter_access
    ADD CONSTRAINT student_chapter_access_pkey PRIMARY KEY (chapter_access_id);


--
-- TOC entry 6860 (class 2606 OID 16890)
-- Name: campuses campuses_pkey; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.campuses
    ADD CONSTRAINT campuses_pkey PRIMARY KEY (campus_id);


--
-- TOC entry 6862 (class 2606 OID 16892)
-- Name: campuses campuses_school_id_campus_code_key; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.campuses
    ADD CONSTRAINT campuses_school_id_campus_code_key UNIQUE (school_id, campus_code);


--
-- TOC entry 7191 (class 2606 OID 19203)
-- Name: classrooms classrooms_pkey; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.classrooms
    ADD CONSTRAINT classrooms_pkey PRIMARY KEY (classroom_id);


--
-- TOC entry 7193 (class 2606 OID 19205)
-- Name: classrooms classrooms_school_id_room_code_key; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.classrooms
    ADD CONSTRAINT classrooms_school_id_room_code_key UNIQUE (school_id, room_code);


--
-- TOC entry 7220 (class 2606 OID 19413)
-- Name: parent_feedback parent_feedback_pkey; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_feedback
    ADD CONSTRAINT parent_feedback_pkey PRIMARY KEY (feedback_id);


--
-- TOC entry 7218 (class 2606 OID 19383)
-- Name: parent_meetings parent_meetings_pkey; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_meetings
    ADD CONSTRAINT parent_meetings_pkey PRIMARY KEY (meeting_id);


--
-- TOC entry 7214 (class 2606 OID 19349)
-- Name: parent_student_links parent_student_links_parent_id_student_id_key; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_student_links
    ADD CONSTRAINT parent_student_links_parent_id_student_id_key UNIQUE (parent_id, student_id);


--
-- TOC entry 7216 (class 2606 OID 19347)
-- Name: parent_student_links parent_student_links_pkey; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_student_links
    ADD CONSTRAINT parent_student_links_pkey PRIMARY KEY (parent_student_link_id);


--
-- TOC entry 7200 (class 2606 OID 19258)
-- Name: periods periods_pkey; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.periods
    ADD CONSTRAINT periods_pkey PRIMARY KEY (period_id);


--
-- TOC entry 7202 (class 2606 OID 19260)
-- Name: periods periods_school_id_period_number_key; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.periods
    ADD CONSTRAINT periods_school_id_period_number_key UNIQUE (school_id, period_number);


--
-- TOC entry 6856 (class 2606 OID 16868)
-- Name: schools schools_pkey; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.schools
    ADD CONSTRAINT schools_pkey PRIMARY KEY (school_id);


--
-- TOC entry 6858 (class 2606 OID 16870)
-- Name: schools schools_school_code_key; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.schools
    ADD CONSTRAINT schools_school_code_key UNIQUE (school_code);


--
-- TOC entry 6875 (class 2606 OID 16935)
-- Name: student_enrolments student_enrolments_pkey; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.student_enrolments
    ADD CONSTRAINT student_enrolments_pkey PRIMARY KEY (enrolment_id);


--
-- TOC entry 6877 (class 2606 OID 16937)
-- Name: student_enrolments student_enrolments_school_id_admission_number_key; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.student_enrolments
    ADD CONSTRAINT student_enrolments_school_id_admission_number_key UNIQUE (school_id, admission_number);


--
-- TOC entry 7196 (class 2606 OID 19227)
-- Name: teacher_assignments teacher_assignments_pkey; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.teacher_assignments
    ADD CONSTRAINT teacher_assignments_pkey PRIMARY KEY (teacher_assignment_id);


--
-- TOC entry 7198 (class 2606 OID 19229)
-- Name: teacher_assignments teacher_assignments_teacher_id_section_id_class_subject_id_key; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.teacher_assignments
    ADD CONSTRAINT teacher_assignments_teacher_id_section_id_class_subject_id_key UNIQUE (teacher_id, section_id, class_subject_id);


--
-- TOC entry 7209 (class 2606 OID 19314)
-- Name: timetable_exceptions timetable_exceptions_pkey; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.timetable_exceptions
    ADD CONSTRAINT timetable_exceptions_pkey PRIMARY KEY (exception_id);


--
-- TOC entry 7211 (class 2606 OID 19316)
-- Name: timetable_exceptions timetable_exceptions_timetable_id_exception_date_key; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.timetable_exceptions
    ADD CONSTRAINT timetable_exceptions_timetable_id_exception_date_key UNIQUE (timetable_id, exception_date);


--
-- TOC entry 7205 (class 2606 OID 19279)
-- Name: timetables timetables_pkey; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.timetables
    ADD CONSTRAINT timetables_pkey PRIMARY KEY (timetable_id);


--
-- TOC entry 7207 (class 2606 OID 19281)
-- Name: timetables timetables_section_id_period_id_day_of_week_key; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.timetables
    ADD CONSTRAINT timetables_section_id_period_id_day_of_week_key UNIQUE (section_id, period_id, day_of_week);


--
-- TOC entry 6864 (class 2606 OID 17052)
-- Name: campuses uq_campus_school; Type: CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.campuses
    ADD CONSTRAINT uq_campus_school UNIQUE (school_id, campus_id);


--
-- TOC entry 6934 (class 1259 OID 17376)
-- Name: idx_chapters_unit_id; Type: INDEX; Schema: academic; Owner: -
--

CREATE INDEX idx_chapters_unit_id ON academic.chapters USING btree (unit_id);


--
-- TOC entry 6935 (class 1259 OID 20528)
-- Name: idx_lms_chapters_syllabus; Type: INDEX; Schema: academic; Owner: -
--

CREATE INDEX idx_lms_chapters_syllabus ON academic.chapters USING btree (syllabus_version_id);


--
-- TOC entry 6938 (class 1259 OID 20529)
-- Name: idx_lms_topics_chapter; Type: INDEX; Schema: academic; Owner: -
--

CREATE INDEX idx_lms_topics_chapter ON academic.topics USING btree (chapter_id);


--
-- TOC entry 7262 (class 1259 OID 20023)
-- Name: idx_ai_generation_status; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_ai_generation_status ON ai_content.generation_requests USING btree (request_status);


--
-- TOC entry 7269 (class 1259 OID 20024)
-- Name: idx_ai_recommendation_student; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_ai_recommendation_student ON ai_content.student_recommendations USING btree (enrolment_id);


--
-- TOC entry 7274 (class 1259 OID 20025)
-- Name: idx_ai_tutor_student; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_ai_tutor_student ON ai_content.ai_tutor_sessions USING btree (enrolment_id);


--
-- TOC entry 7455 (class 1259 OID 21666)
-- Name: idx_document_extractions_status; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_document_extractions_status ON ai_content.document_extractions USING btree (extraction_status);


--
-- TOC entry 7480 (class 1259 OID 21675)
-- Name: idx_scene_audio_status; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_scene_audio_status ON ai_content.scene_audio_tracks USING btree (generation_status);


--
-- TOC entry 7441 (class 1259 OID 21665)
-- Name: idx_source_documents_status; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_source_documents_status ON ai_content.source_documents USING btree (document_status);


--
-- TOC entry 7442 (class 1259 OID 21662)
-- Name: idx_source_documents_tenant; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_source_documents_tenant ON ai_content.source_documents USING btree (tenant_id);


--
-- TOC entry 7443 (class 1259 OID 21664)
-- Name: idx_source_documents_topic; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_source_documents_topic ON ai_content.source_documents USING btree (topic_id);


--
-- TOC entry 7444 (class 1259 OID 21663)
-- Name: idx_source_documents_uploader; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_source_documents_uploader ON ai_content.source_documents USING btree (uploaded_by);


--
-- TOC entry 7461 (class 1259 OID 21669)
-- Name: idx_video_jobs_document; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_video_jobs_document ON ai_content.video_generation_jobs USING btree (document_id);


--
-- TOC entry 7462 (class 1259 OID 21672)
-- Name: idx_video_jobs_lesson; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_video_jobs_lesson ON ai_content.video_generation_jobs USING btree (lesson_id);


--
-- TOC entry 7463 (class 1259 OID 21670)
-- Name: idx_video_jobs_status; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_video_jobs_status ON ai_content.video_generation_jobs USING btree (job_status);


--
-- TOC entry 7464 (class 1259 OID 21668)
-- Name: idx_video_jobs_tenant; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_video_jobs_tenant ON ai_content.video_generation_jobs USING btree (tenant_id);


--
-- TOC entry 7465 (class 1259 OID 21671)
-- Name: idx_video_jobs_topic; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_video_jobs_topic ON ai_content.video_generation_jobs USING btree (topic_id);


--
-- TOC entry 7485 (class 1259 OID 21676)
-- Name: idx_video_render_status; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_video_render_status ON ai_content.video_render_jobs USING btree (render_status);


--
-- TOC entry 7475 (class 1259 OID 21674)
-- Name: idx_video_scenes_status; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_video_scenes_status ON ai_content.video_scenes USING btree (scene_status);


--
-- TOC entry 7468 (class 1259 OID 21673)
-- Name: idx_video_scripts_status; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_video_scripts_status ON ai_content.video_scripts USING btree (script_status);


--
-- TOC entry 7456 (class 1259 OID 21667)
-- Name: idx_voice_profiles_language; Type: INDEX; Schema: ai_content; Owner: -
--

CREATE INDEX idx_voice_profiles_language ON ai_content.voice_profiles USING btree (language_code, is_active);


--
-- TOC entry 7323 (class 1259 OID 20378)
-- Name: idx_daily_metrics_date; Type: INDEX; Schema: analytics; Owner: -
--

CREATE INDEX idx_daily_metrics_date ON analytics.student_daily_metrics USING btree (metric_date);


--
-- TOC entry 7332 (class 1259 OID 20379)
-- Name: idx_learning_risk_student; Type: INDEX; Schema: analytics; Owner: -
--

CREATE INDEX idx_learning_risk_student ON analytics.learning_risk_flags USING btree (enrolment_id, status);


--
-- TOC entry 7087 (class 1259 OID 18517)
-- Name: idx_assessment_questions_question; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_assessment_questions_question ON assessment.assessment_questions USING btree (question_id);


--
-- TOC entry 7068 (class 1259 OID 18516)
-- Name: idx_assessments_chapter; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_assessments_chapter ON assessment.assessments USING btree (chapter_id);


--
-- TOC entry 7069 (class 1259 OID 21203)
-- Name: idx_assessments_delivery_mode; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_assessments_delivery_mode ON assessment.assessments USING btree (delivery_mode);


--
-- TOC entry 7070 (class 1259 OID 18515)
-- Name: idx_assessments_syllabus; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_assessments_syllabus ON assessment.assessments USING btree (syllabus_version_id);


--
-- TOC entry 7071 (class 1259 OID 20961)
-- Name: idx_assessments_topic; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_assessments_topic ON assessment.assessments USING btree (topic_id);


--
-- TOC entry 7072 (class 1259 OID 20962)
-- Name: idx_assessments_unit; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_assessments_unit ON assessment.assessments USING btree (unit_id);


--
-- TOC entry 7094 (class 1259 OID 18518)
-- Name: idx_attempts_enrolment; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_attempts_enrolment ON assessment.assessment_attempts USING btree (enrolment_id);


--
-- TOC entry 7547 (class 1259 OID 22336)
-- Name: idx_frequency_percentage; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_frequency_percentage ON assessment.question_frequency_statistics USING btree (frequency_percentage DESC);


--
-- TOC entry 7435 (class 1259 OID 21201)
-- Name: idx_interaction_events_answer; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_interaction_events_answer ON assessment.question_interaction_events USING btree (student_answer_id, event_at);


--
-- TOC entry 7436 (class 1259 OID 21202)
-- Name: idx_interaction_events_type; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_interaction_events_type ON assessment.question_interaction_events USING btree (event_type);


--
-- TOC entry 7552 (class 1259 OID 22338)
-- Name: idx_paper_processing_paper; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_paper_processing_paper ON assessment.paper_processing_jobs USING btree (paper_id);


--
-- TOC entry 7553 (class 1259 OID 22337)
-- Name: idx_paper_processing_status; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_paper_processing_status ON assessment.paper_processing_jobs USING btree (job_status);


--
-- TOC entry 7532 (class 1259 OID 22333)
-- Name: idx_previous_mapping_chapter; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_previous_mapping_chapter ON assessment.previous_year_question_mappings USING btree (chapter_id);


--
-- TOC entry 7533 (class 1259 OID 22331)
-- Name: idx_previous_mapping_topic; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_previous_mapping_topic ON assessment.previous_year_question_mappings USING btree (topic_id);


--
-- TOC entry 7534 (class 1259 OID 22332)
-- Name: idx_previous_mapping_unit; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_previous_mapping_unit ON assessment.previous_year_question_mappings USING btree (unit_id);


--
-- TOC entry 7515 (class 1259 OID 22327)
-- Name: idx_previous_papers_status; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_previous_papers_status ON assessment.previous_year_papers USING btree (processing_status);


--
-- TOC entry 7516 (class 1259 OID 22325)
-- Name: idx_previous_papers_subject_year; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_previous_papers_subject_year ON assessment.previous_year_papers USING btree (class_subject_id, examination_year);


--
-- TOC entry 7517 (class 1259 OID 22326)
-- Name: idx_previous_papers_tenant; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_previous_papers_tenant ON assessment.previous_year_papers USING btree (tenant_id);


--
-- TOC entry 7525 (class 1259 OID 22329)
-- Name: idx_previous_questions_hash; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_previous_questions_hash ON assessment.previous_year_questions USING btree (question_hash);


--
-- TOC entry 7526 (class 1259 OID 22330)
-- Name: idx_previous_questions_marks; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_previous_questions_marks ON assessment.previous_year_questions USING btree (marks);


--
-- TOC entry 7527 (class 1259 OID 22328)
-- Name: idx_previous_questions_paper; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_previous_questions_paper ON assessment.previous_year_questions USING btree (paper_id);


--
-- TOC entry 7035 (class 1259 OID 18509)
-- Name: idx_question_banks_syllabus; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_question_banks_syllabus ON assessment.question_banks USING btree (syllabus_version_id);


--
-- TOC entry 7059 (class 1259 OID 18514)
-- Name: idx_question_outcomes_outcome; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_question_outcomes_outcome ON assessment.question_learning_outcomes USING btree (learning_outcome_id);


--
-- TOC entry 7040 (class 1259 OID 18513)
-- Name: idx_questions_bank; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_questions_bank ON assessment.questions USING btree (question_bank_id);


--
-- TOC entry 7041 (class 1259 OID 18510)
-- Name: idx_questions_chapter; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_questions_chapter ON assessment.questions USING btree (chapter_id);


--
-- TOC entry 7042 (class 1259 OID 21200)
-- Name: idx_questions_configuration; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_questions_configuration ON assessment.questions USING gin (question_configuration);


--
-- TOC entry 7043 (class 1259 OID 18511)
-- Name: idx_questions_topic; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_questions_topic ON assessment.questions USING btree (topic_id);


--
-- TOC entry 7044 (class 1259 OID 18512)
-- Name: idx_questions_type; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_questions_type ON assessment.questions USING btree (question_type_id);


--
-- TOC entry 7110 (class 1259 OID 18520)
-- Name: idx_results_status; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_results_status ON assessment.assessment_results USING btree (result_status);


--
-- TOC entry 7539 (class 1259 OID 22334)
-- Name: idx_similarity_groups_subject; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_similarity_groups_subject ON assessment.question_similarity_groups USING btree (tenant_id, class_subject_id);


--
-- TOC entry 7542 (class 1259 OID 22335)
-- Name: idx_similarity_members_question; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_similarity_members_question ON assessment.question_similarity_members USING btree (previous_question_id);


--
-- TOC entry 7096 (class 1259 OID 18519)
-- Name: idx_student_answers_question; Type: INDEX; Schema: assessment; Owner: -
--

CREATE INDEX idx_student_answers_question ON assessment.student_answers USING btree (assessment_question_id);


--
-- TOC entry 7095 (class 1259 OID 18378)
-- Name: uq_active_assessment_attempt; Type: INDEX; Schema: assessment; Owner: -
--

CREATE UNIQUE INDEX uq_active_assessment_attempt ON assessment.assessment_attempts USING btree (assessment_id, enrolment_id) WHERE ((attempt_status)::text = 'IN_PROGRESS'::text);


--
-- TOC entry 7105 (class 1259 OID 18462)
-- Name: uq_final_answer_evaluation; Type: INDEX; Schema: assessment; Owner: -
--

CREATE UNIQUE INDEX uq_final_answer_evaluation ON assessment.answer_evaluations USING btree (student_answer_id) WHERE (is_final = true);


--
-- TOC entry 7524 (class 1259 OID 22008)
-- Name: uq_previous_paper_checksum; Type: INDEX; Schema: assessment; Owner: -
--

CREATE UNIQUE INDEX uq_previous_paper_checksum ON assessment.previous_year_papers USING btree (tenant_id, file_checksum) WHERE (file_checksum IS NOT NULL);


--
-- TOC entry 7145 (class 1259 OID 19051)
-- Name: idx_assignments_due_date; Type: INDEX; Schema: assignment; Owner: -
--

CREATE INDEX idx_assignments_due_date ON assignment.assignments USING btree (due_date);


--
-- TOC entry 7146 (class 1259 OID 19050)
-- Name: idx_assignments_section; Type: INDEX; Schema: assignment; Owner: -
--

CREATE INDEX idx_assignments_section ON assignment.assignments USING btree (section_id);


--
-- TOC entry 7155 (class 1259 OID 19052)
-- Name: idx_submissions_enrolment; Type: INDEX; Schema: assignment; Owner: -
--

CREATE INDEX idx_submissions_enrolment ON assignment.assignment_submissions USING btree (enrolment_id);


--
-- TOC entry 7181 (class 1259 OID 19327)
-- Name: idx_attendance_enrolment; Type: INDEX; Schema: attendance; Owner: -
--

CREATE INDEX idx_attendance_enrolment ON attendance.attendance_records USING btree (enrolment_id);


--
-- TOC entry 7176 (class 1259 OID 19328)
-- Name: idx_attendance_session_date; Type: INDEX; Schema: attendance; Owner: -
--

CREATE INDEX idx_attendance_session_date ON attendance.attendance_sessions USING btree (attendance_date);


--
-- TOC entry 7343 (class 1259 OID 20486)
-- Name: idx_audit_activity_user; Type: INDEX; Schema: audit; Owner: -
--

CREATE INDEX idx_audit_activity_user ON audit.activity_logs USING btree (user_id, created_at);


--
-- TOC entry 7346 (class 1259 OID 20485)
-- Name: idx_audit_changes_table; Type: INDEX; Schema: audit; Owner: -
--

CREATE INDEX idx_audit_changes_table ON audit.database_change_logs USING btree (schema_name, table_name, changed_at);


--
-- TOC entry 7347 (class 1259 OID 20488)
-- Name: idx_login_attempt_user; Type: INDEX; Schema: audit; Owner: -
--

CREATE INDEX idx_login_attempt_user ON audit.login_attempts USING btree (user_id, attempted_at);


--
-- TOC entry 7350 (class 1259 OID 20487)
-- Name: idx_security_event_severity; Type: INDEX; Schema: audit; Owner: -
--

CREATE INDEX idx_security_event_severity ON audit.security_events USING btree (severity, detected_at);


--
-- TOC entry 7301 (class 1259 OID 20241)
-- Name: idx_invoice_tenant; Type: INDEX; Schema: billing; Owner: -
--

CREATE INDEX idx_invoice_tenant ON billing.invoices USING btree (tenant_id);


--
-- TOC entry 7308 (class 1259 OID 20242)
-- Name: idx_payment_invoice; Type: INDEX; Schema: billing; Owner: -
--

CREATE INDEX idx_payment_invoice ON billing.payments USING btree (invoice_id);


--
-- TOC entry 7298 (class 1259 OID 20240)
-- Name: idx_subscription_tenant; Type: INDEX; Schema: billing; Owner: -
--

CREATE INDEX idx_subscription_tenant ON billing.subscriptions USING btree (tenant_id);


--
-- TOC entry 7238 (class 1259 OID 19678)
-- Name: idx_messages_conversation; Type: INDEX; Schema: communication; Owner: -
--

CREATE INDEX idx_messages_conversation ON communication.messages USING btree (conversation_id, sent_at);


--
-- TOC entry 7225 (class 1259 OID 19677)
-- Name: idx_notifications_user_read; Type: INDEX; Schema: communication; Owner: -
--

CREATE INDEX idx_notifications_user_read ON communication.notifications USING btree (user_id, is_read);


--
-- TOC entry 7247 (class 1259 OID 19679)
-- Name: idx_support_tickets_status; Type: INDEX; Schema: communication; Owner: -
--

CREATE INDEX idx_support_tickets_status ON communication.support_tickets USING btree (status);


--
-- TOC entry 7370 (class 1259 OID 20955)
-- Name: idx_adventure_paths_unit; Type: INDEX; Schema: gamification; Owner: -
--

CREATE INDEX idx_adventure_paths_unit ON gamification.adventure_paths USING btree (unit_id);


--
-- TOC entry 7359 (class 1259 OID 20954)
-- Name: idx_adventures_syllabus; Type: INDEX; Schema: gamification; Owner: -
--

CREATE INDEX idx_adventures_syllabus ON gamification.adventures USING btree (syllabus_version_id);


--
-- TOC entry 7380 (class 1259 OID 20957)
-- Name: idx_checkpoint_progress_status; Type: INDEX; Schema: gamification; Owner: -
--

CREATE INDEX idx_checkpoint_progress_status ON gamification.student_checkpoint_progress USING btree (enrolment_id, progress_status);


--
-- TOC entry 7377 (class 1259 OID 20956)
-- Name: idx_checkpoint_topic; Type: INDEX; Schema: gamification; Owner: -
--

CREATE INDEX idx_checkpoint_topic ON gamification.adventure_checkpoints USING btree (topic_id);


--
-- TOC entry 7390 (class 1259 OID 20958)
-- Name: idx_collected_keys_key; Type: INDEX; Schema: gamification; Owner: -
--

CREATE INDEX idx_collected_keys_key ON gamification.student_collected_keys USING btree (key_id);


--
-- TOC entry 7418 (class 1259 OID 21007)
-- Name: idx_game_adventure_status; Type: INDEX; Schema: gamification; Owner: -
--

CREATE INDEX idx_game_adventure_status ON gamification.student_adventure_progress USING btree (enrolment_id, adventure_status);


--
-- TOC entry 7412 (class 1259 OID 21006)
-- Name: idx_game_badge_result; Type: INDEX; Schema: gamification; Owner: -
--

CREATE INDEX idx_game_badge_result ON gamification.student_badges USING btree (earned_result_id);


--
-- TOC entry 7381 (class 1259 OID 21004)
-- Name: idx_game_checkpoint_result; Type: INDEX; Schema: gamification; Owner: -
--

CREATE INDEX idx_game_checkpoint_result ON gamification.student_checkpoint_progress USING btree (successful_result_id);


--
-- TOC entry 7391 (class 1259 OID 21005)
-- Name: idx_game_key_result; Type: INDEX; Schema: gamification; Owner: -
--

CREATE INDEX idx_game_key_result ON gamification.student_collected_keys USING btree (earned_result_id);


--
-- TOC entry 7413 (class 1259 OID 20959)
-- Name: idx_student_badges_badge; Type: INDEX; Schema: gamification; Owner: -
--

CREATE INDEX idx_student_badges_badge ON gamification.student_badges USING btree (badge_id);


--
-- TOC entry 7402 (class 1259 OID 20960)
-- Name: idx_student_gate_status; Type: INDEX; Schema: gamification; Owner: -
--

CREATE INDEX idx_student_gate_status ON gamification.student_gate_access USING btree (enrolment_id, access_status);


--
-- TOC entry 7411 (class 1259 OID 20990)
-- Name: uq_adventure_completion_badge; Type: INDEX; Schema: gamification; Owner: -
--

CREATE UNIQUE INDEX uq_adventure_completion_badge ON gamification.badges USING btree (adventure_id) WHERE ((badge_type)::text = 'COURSE_COMPLETION'::text);


--
-- TOC entry 7378 (class 1259 OID 20711)
-- Name: uq_gamification_path_topic; Type: INDEX; Schema: gamification; Owner: -
--

CREATE UNIQUE INDEX uq_gamification_path_topic ON gamification.adventure_checkpoints USING btree (path_id, topic_id) WHERE (topic_id IS NOT NULL);


--
-- TOC entry 7379 (class 1259 OID 20712)
-- Name: uq_gamification_unit_assessment; Type: INDEX; Schema: gamification; Owner: -
--

CREATE UNIQUE INDEX uq_gamification_unit_assessment ON gamification.adventure_checkpoints USING btree (path_id) WHERE ((checkpoint_type)::text = 'UNIT_ASSESSMENT'::text);


--
-- TOC entry 6827 (class 1259 OID 20524)
-- Name: idx_lms_users_tenant; Type: INDEX; Schema: identity; Owner: -
--

CREATE INDEX idx_lms_users_tenant ON identity.users USING btree (tenant_id);


--
-- TOC entry 7018 (class 1259 OID 17977)
-- Name: idx_bookmarks_content; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_bookmarks_content ON learning.bookmarks USING btree (content_id);


--
-- TOC entry 7000 (class 1259 OID 17974)
-- Name: idx_chapter_progress_chapter; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_chapter_progress_chapter ON learning.student_chapter_progress USING btree (chapter_id);


--
-- TOC entry 6958 (class 1259 OID 17672)
-- Name: idx_content_assets_tenant; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_content_assets_tenant ON learning.content_assets USING btree (tenant_id);


--
-- TOC entry 6978 (class 1259 OID 17675)
-- Name: idx_content_reviews_reviewer; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_content_reviews_reviewer ON learning.content_reviews USING btree (reviewer_id);


--
-- TOC entry 6979 (class 1259 OID 17674)
-- Name: idx_content_reviews_version; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_content_reviews_version ON learning.content_reviews USING btree (content_version_id);


--
-- TOC entry 6975 (class 1259 OID 17676)
-- Name: idx_content_translations_asset; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_content_translations_asset ON learning.content_translations USING btree (translated_asset_id);


--
-- TOC entry 6968 (class 1259 OID 17673)
-- Name: idx_content_versions_asset; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_content_versions_asset ON learning.content_versions USING btree (asset_id);


--
-- TOC entry 7027 (class 1259 OID 17982)
-- Name: idx_learning_activity_enrolment; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_learning_activity_enrolment ON learning.learning_activity_logs USING btree (enrolment_id, activity_at DESC);


--
-- TOC entry 7028 (class 1259 OID 17983)
-- Name: idx_learning_activity_type; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_learning_activity_type ON learning.learning_activity_logs USING btree (activity_type, activity_at DESC);


--
-- TOC entry 6990 (class 1259 OID 17972)
-- Name: idx_lesson_progress_lesson; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_lesson_progress_lesson ON learning.student_lesson_progress USING btree (lesson_id);


--
-- TOC entry 6969 (class 1259 OID 20532)
-- Name: idx_lms_content_versions; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_lms_content_versions ON learning.content_versions USING btree (content_id);


--
-- TOC entry 6959 (class 1259 OID 20531)
-- Name: idx_lms_contents_lesson; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_lms_contents_lesson ON learning.lesson_contents USING btree (lesson_id);


--
-- TOC entry 6949 (class 1259 OID 20530)
-- Name: idx_lms_lessons_topic; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_lms_lessons_topic ON learning.lessons USING btree (topic_id);


--
-- TOC entry 7010 (class 1259 OID 20533)
-- Name: idx_lms_study_sessions; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_lms_study_sessions ON learning.study_sessions USING btree (enrolment_id, started_at);


--
-- TOC entry 7023 (class 1259 OID 17980)
-- Name: idx_revision_history_enrolment; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_revision_history_enrolment ON learning.revision_history USING btree (enrolment_id, recommended_at DESC);


--
-- TOC entry 7024 (class 1259 OID 17981)
-- Name: idx_revision_history_topic; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_revision_history_topic ON learning.revision_history USING btree (topic_id);


--
-- TOC entry 7511 (class 1259 OID 22323)
-- Name: idx_revision_sessions_student; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_revision_sessions_student ON learning.student_revision_sessions USING btree (enrolment_id);


--
-- TOC entry 7512 (class 1259 OID 22324)
-- Name: idx_revision_sessions_summary; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_revision_sessions_summary ON learning.student_revision_sessions USING btree (summary_version_id);


--
-- TOC entry 7490 (class 1259 OID 22319)
-- Name: idx_revision_summary_chapter; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_revision_summary_chapter ON learning.revision_summaries USING btree (chapter_id);


--
-- TOC entry 7491 (class 1259 OID 22322)
-- Name: idx_revision_summary_status; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_revision_summary_status ON learning.revision_summaries USING btree (summary_status);


--
-- TOC entry 7492 (class 1259 OID 22320)
-- Name: idx_revision_summary_syllabus; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_revision_summary_syllabus ON learning.revision_summaries USING btree (syllabus_version_id);


--
-- TOC entry 7493 (class 1259 OID 22321)
-- Name: idx_revision_summary_tenant; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_revision_summary_tenant ON learning.revision_summaries USING btree (tenant_id);


--
-- TOC entry 7494 (class 1259 OID 22317)
-- Name: idx_revision_summary_topic; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_revision_summary_topic ON learning.revision_summaries USING btree (topic_id);


--
-- TOC entry 7495 (class 1259 OID 22318)
-- Name: idx_revision_summary_unit; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_revision_summary_unit ON learning.revision_summaries USING btree (unit_id);


--
-- TOC entry 7019 (class 1259 OID 17978)
-- Name: idx_student_notes_enrolment; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_student_notes_enrolment ON learning.student_notes USING btree (enrolment_id);


--
-- TOC entry 7020 (class 1259 OID 17979)
-- Name: idx_student_notes_lesson; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_student_notes_lesson ON learning.student_notes USING btree (lesson_id);


--
-- TOC entry 7011 (class 1259 OID 17976)
-- Name: idx_study_sessions_enrolment; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_study_sessions_enrolment ON learning.study_sessions USING btree (enrolment_id, started_at DESC);


--
-- TOC entry 6995 (class 1259 OID 17973)
-- Name: idx_topic_progress_topic; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_topic_progress_topic ON learning.student_topic_progress USING btree (topic_id);


--
-- TOC entry 6984 (class 1259 OID 17677)
-- Name: idx_video_captions_asset; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_video_captions_asset ON learning.video_captions USING btree (caption_asset_id);


--
-- TOC entry 7005 (class 1259 OID 17975)
-- Name: idx_video_history_video; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_video_history_video ON learning.video_watch_history USING btree (video_id);


--
-- TOC entry 7283 (class 1259 OID 20026)
-- Name: idx_video_playback_student; Type: INDEX; Schema: learning; Owner: -
--

CREATE INDEX idx_video_playback_student ON learning.video_playback_events USING btree (enrolment_id, event_at);


--
-- TOC entry 6970 (class 1259 OID 17520)
-- Name: uq_content_published_version; Type: INDEX; Schema: learning; Owner: -
--

CREATE UNIQUE INDEX uq_content_published_version ON learning.content_versions USING btree (content_id) WHERE ((status)::text = 'PUBLISHED'::text);


--
-- TOC entry 7502 (class 1259 OID 21809)
-- Name: uq_published_revision_summary_version; Type: INDEX; Schema: learning; Owner: -
--

CREATE UNIQUE INDEX uq_published_revision_summary_version ON learning.revision_summary_versions USING btree (summary_id) WHERE ((version_status)::text = 'PUBLISHED'::text);


--
-- TOC entry 6985 (class 1259 OID 17671)
-- Name: uq_video_default_caption; Type: INDEX; Schema: learning; Owner: -
--

CREATE UNIQUE INDEX uq_video_default_caption ON learning.video_captions USING btree (video_id) WHERE (is_default = true);


--
-- TOC entry 7121 (class 1259 OID 18776)
-- Name: idx_chapter_access_chapter; Type: INDEX; Schema: progression; Owner: -
--

CREATE INDEX idx_chapter_access_chapter ON progression.student_chapter_access USING btree (chapter_id);


--
-- TOC entry 7122 (class 1259 OID 18777)
-- Name: idx_chapter_access_status; Type: INDEX; Schema: progression; Owner: -
--

CREATE INDEX idx_chapter_access_status ON progression.student_chapter_access USING btree (enrolment_id, access_status);


--
-- TOC entry 7137 (class 1259 OID 18780)
-- Name: idx_faculty_override_enrolment; Type: INDEX; Schema: progression; Owner: -
--

CREATE INDEX idx_faculty_override_enrolment ON progression.faculty_overrides USING btree (enrolment_id);


--
-- TOC entry 7138 (class 1259 OID 18781)
-- Name: idx_faculty_override_status; Type: INDEX; Schema: progression; Owner: -
--

CREATE INDEX idx_faculty_override_status ON progression.faculty_overrides USING btree (override_status);


--
-- TOC entry 7120 (class 1259 OID 18775)
-- Name: idx_prerequisite_chapter; Type: INDEX; Schema: progression; Owner: -
--

CREATE INDEX idx_prerequisite_chapter ON progression.chapter_prerequisites USING btree (prerequisite_chapter_id);


--
-- TOC entry 7127 (class 1259 OID 18779)
-- Name: idx_progression_evaluation_chapter; Type: INDEX; Schema: progression; Owner: -
--

CREATE INDEX idx_progression_evaluation_chapter ON progression.progression_evaluations USING btree (chapter_id);


--
-- TOC entry 7128 (class 1259 OID 18778)
-- Name: idx_progression_evaluation_enrolment; Type: INDEX; Schema: progression; Owner: -
--

CREATE INDEX idx_progression_evaluation_enrolment ON progression.progression_evaluations USING btree (enrolment_id, evaluated_at DESC);


--
-- TOC entry 7129 (class 1259 OID 18816)
-- Name: idx_progression_result; Type: INDEX; Schema: progression; Owner: -
--

CREATE INDEX idx_progression_result ON progression.progression_evaluations USING btree (result_id);


--
-- TOC entry 7130 (class 1259 OID 18817)
-- Name: idx_progression_student_chapter; Type: INDEX; Schema: progression; Owner: -
--

CREATE INDEX idx_progression_student_chapter ON progression.progression_evaluations USING btree (enrolment_id, chapter_id);


--
-- TOC entry 7142 (class 1259 OID 18782)
-- Name: idx_unlock_history_access; Type: INDEX; Schema: progression; Owner: -
--

CREATE INDEX idx_unlock_history_access ON progression.chapter_unlock_history USING btree (chapter_access_id, changed_at DESC);


--
-- TOC entry 7115 (class 1259 OID 18562)
-- Name: uq_active_progression_policy; Type: INDEX; Schema: progression; Owner: -
--

CREATE UNIQUE INDEX uq_active_progression_policy ON progression.progression_policies USING btree (syllabus_version_id) WHERE (is_active = true);


--
-- TOC entry 7139 (class 1259 OID 18734)
-- Name: uq_pending_faculty_override; Type: INDEX; Schema: progression; Owner: -
--

CREATE UNIQUE INDEX uq_pending_faculty_override ON progression.faculty_overrides USING btree (enrolment_id, chapter_id) WHERE ((override_status)::text = 'PENDING'::text);


--
-- TOC entry 6871 (class 1259 OID 18796)
-- Name: idx_enrolment_section; Type: INDEX; Schema: school; Owner: -
--

CREATE INDEX idx_enrolment_section ON school.student_enrolments USING btree (section_id);


--
-- TOC entry 6872 (class 1259 OID 20527)
-- Name: idx_lms_enrolment_school_year; Type: INDEX; Schema: school; Owner: -
--

CREATE INDEX idx_lms_enrolment_school_year ON school.student_enrolments USING btree (school_id, academic_year_id);


--
-- TOC entry 6873 (class 1259 OID 20526)
-- Name: idx_lms_enrolment_student; Type: INDEX; Schema: school; Owner: -
--

CREATE INDEX idx_lms_enrolment_student ON school.student_enrolments USING btree (student_id);


--
-- TOC entry 6854 (class 1259 OID 20525)
-- Name: idx_lms_schools_tenant; Type: INDEX; Schema: school; Owner: -
--

CREATE INDEX idx_lms_schools_tenant ON school.schools USING btree (tenant_id);


--
-- TOC entry 7212 (class 1259 OID 19676)
-- Name: idx_parent_student; Type: INDEX; Schema: school; Owner: -
--

CREATE INDEX idx_parent_student ON school.parent_student_links USING btree (student_id);


--
-- TOC entry 7194 (class 1259 OID 19329)
-- Name: idx_teacher_assignment_teacher; Type: INDEX; Schema: school; Owner: -
--

CREATE INDEX idx_teacher_assignment_teacher ON school.teacher_assignments USING btree (teacher_id);


--
-- TOC entry 7203 (class 1259 OID 19330)
-- Name: idx_timetable_day; Type: INDEX; Schema: school; Owner: -
--

CREATE INDEX idx_timetable_day ON school.timetables USING btree (day_of_week, period_id);


--
-- TOC entry 7924 (class 2620 OID 18785)
-- Name: syllabus_versions trg_auto_create_progression_policy; Type: TRIGGER; Schema: academic; Owner: -
--

CREATE TRIGGER trg_auto_create_progression_policy AFTER INSERT ON academic.syllabus_versions FOR EACH ROW EXECUTE FUNCTION progression.auto_create_policy();


--
-- TOC entry 7927 (class 2620 OID 20493)
-- Name: chapters trg_lms_updated_at; Type: TRIGGER; Schema: academic; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON academic.chapters FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7929 (class 2620 OID 20495)
-- Name: learning_outcomes trg_lms_updated_at; Type: TRIGGER; Schema: academic; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON academic.learning_outcomes FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7925 (class 2620 OID 20491)
-- Name: syllabus_versions trg_lms_updated_at; Type: TRIGGER; Schema: academic; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON academic.syllabus_versions FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7928 (class 2620 OID 20494)
-- Name: topics trg_lms_updated_at; Type: TRIGGER; Schema: academic; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON academic.topics FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7926 (class 2620 OID 20492)
-- Name: units trg_lms_updated_at; Type: TRIGGER; Schema: academic; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON academic.units FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7971 (class 2620 OID 21678)
-- Name: source_documents trg_source_document_updated; Type: TRIGGER; Schema: ai_content; Owner: -
--

CREATE TRIGGER trg_source_document_updated BEFORE UPDATE ON ai_content.source_documents FOR EACH ROW EXECUTE FUNCTION ai_content.update_multimedia_timestamp();


--
-- TOC entry 7972 (class 2620 OID 21679)
-- Name: video_generation_jobs trg_video_job_updated; Type: TRIGGER; Schema: ai_content; Owner: -
--

CREATE TRIGGER trg_video_job_updated BEFORE UPDATE ON ai_content.video_generation_jobs FOR EACH ROW EXECUTE FUNCTION ai_content.update_multimedia_timestamp();


--
-- TOC entry 7974 (class 2620 OID 21681)
-- Name: video_scenes trg_video_scene_updated; Type: TRIGGER; Schema: ai_content; Owner: -
--

CREATE TRIGGER trg_video_scene_updated BEFORE UPDATE ON ai_content.video_scenes FOR EACH ROW EXECUTE FUNCTION ai_content.update_multimedia_timestamp();


--
-- TOC entry 7973 (class 2620 OID 21680)
-- Name: video_scripts trg_video_script_updated; Type: TRIGGER; Schema: ai_content; Owner: -
--

CREATE TRIGGER trg_video_script_updated BEFORE UPDATE ON ai_content.video_scripts FOR EACH ROW EXECUTE FUNCTION ai_content.update_multimedia_timestamp();


--
-- TOC entry 7961 (class 2620 OID 20516)
-- Name: student_subject_metrics trg_lms_updated_at; Type: TRIGGER; Schema: analytics; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON analytics.student_subject_metrics FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7946 (class 2620 OID 20480)
-- Name: assessment_results trg_audit_assessment_results; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_audit_assessment_results AFTER INSERT OR DELETE OR UPDATE ON assessment.assessment_results FOR EACH ROW EXECUTE FUNCTION audit.log_database_changes();


--
-- TOC entry 7947 (class 2620 OID 18809)
-- Name: assessment_results trg_auto_process_assessment_result; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_auto_process_assessment_result AFTER INSERT OR UPDATE OF result_status, obtained_marks, total_marks ON assessment.assessment_results FOR EACH ROW EXECUTE FUNCTION progression.auto_process_assessment_result();


--
-- TOC entry 7943 (class 2620 OID 20976)
-- Name: assessment_attempts trg_gamification_assessment_guard; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_gamification_assessment_guard BEFORE INSERT OR UPDATE OF assessment_id, enrolment_id ON assessment.assessment_attempts FOR EACH ROW EXECUTE FUNCTION gamification.guard_assessment_attempt();


--
-- TOC entry 7948 (class 2620 OID 20980)
-- Name: assessment_results trg_gamification_auto_result; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_gamification_auto_result AFTER INSERT OR UPDATE OF result_status, obtained_marks, total_marks ON assessment.assessment_results FOR EACH ROW EXECUTE FUNCTION gamification.auto_process_result();


--
-- TOC entry 7944 (class 2620 OID 20509)
-- Name: assessment_attempts trg_lms_updated_at; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON assessment.assessment_attempts FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7949 (class 2620 OID 20510)
-- Name: assessment_results trg_lms_updated_at; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON assessment.assessment_results FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7942 (class 2620 OID 20508)
-- Name: assessments trg_lms_updated_at; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON assessment.assessments FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7941 (class 2620 OID 20506)
-- Name: question_answer_keys trg_lms_updated_at; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON assessment.question_answer_keys FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7939 (class 2620 OID 20505)
-- Name: question_banks trg_lms_updated_at; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON assessment.question_banks FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7940 (class 2620 OID 20507)
-- Name: questions trg_lms_updated_at; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON assessment.questions FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7945 (class 2620 OID 20511)
-- Name: student_answers trg_lms_updated_at; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON assessment.student_answers FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7977 (class 2620 OID 22340)
-- Name: previous_year_papers trg_previous_paper_updated; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_previous_paper_updated BEFORE UPDATE ON assessment.previous_year_papers FOR EACH ROW EXECUTE FUNCTION ai_content.update_multimedia_timestamp();


--
-- TOC entry 7979 (class 2620 OID 22341)
-- Name: question_similarity_groups trg_similarity_group_updated; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_similarity_group_updated BEFORE UPDATE ON assessment.question_similarity_groups FOR EACH ROW EXECUTE FUNCTION ai_content.update_multimedia_timestamp();


--
-- TOC entry 7978 (class 2620 OID 22296)
-- Name: previous_year_question_mappings trg_validate_previous_question_mapping; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_validate_previous_question_mapping BEFORE INSERT OR UPDATE ON assessment.previous_year_question_mappings FOR EACH ROW EXECUTE FUNCTION assessment.validate_previous_question_mapping();


--
-- TOC entry 7980 (class 2620 OID 22294)
-- Name: question_similarity_members trg_validate_question_similarity_member; Type: TRIGGER; Schema: assessment; Owner: -
--

CREATE TRIGGER trg_validate_question_similarity_member BEFORE INSERT OR UPDATE ON assessment.question_similarity_members FOR EACH ROW EXECUTE FUNCTION assessment.validate_question_similarity_member();


--
-- TOC entry 7956 (class 2620 OID 20514)
-- Name: assignments trg_lms_updated_at; Type: TRIGGER; Schema: assignment; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON assignment.assignments FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7957 (class 2620 OID 20518)
-- Name: assignment_submissions trg_validate_assignment_submission; Type: TRIGGER; Schema: assignment; Owner: -
--

CREATE TRIGGER trg_validate_assignment_submission BEFORE INSERT OR UPDATE OF submission_status ON assignment.assignment_submissions FOR EACH ROW EXECUTE FUNCTION assignment.validate_submission();


--
-- TOC entry 7958 (class 2620 OID 20520)
-- Name: attendance_records trg_validate_attendance; Type: TRIGGER; Schema: attendance; Owner: -
--

CREATE TRIGGER trg_validate_attendance BEFORE INSERT OR UPDATE ON attendance.attendance_records FOR EACH ROW EXECUTE FUNCTION attendance.validate_attendance();


--
-- TOC entry 7960 (class 2620 OID 20483)
-- Name: payments trg_audit_payments; Type: TRIGGER; Schema: billing; Owner: -
--

CREATE TRIGGER trg_audit_payments AFTER INSERT OR DELETE OR UPDATE ON billing.payments FOR EACH ROW EXECUTE FUNCTION audit.log_database_changes();


--
-- TOC entry 7959 (class 2620 OID 20515)
-- Name: notification_preferences trg_lms_updated_at; Type: TRIGGER; Schema: communication; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON communication.notification_preferences FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7965 (class 2620 OID 20992)
-- Name: adventure_checkpoints trg_checkpoint_mapping_guard; Type: TRIGGER; Schema: gamification; Owner: -
--

CREATE TRIGGER trg_checkpoint_mapping_guard BEFORE INSERT OR UPDATE OF assessment_id ON gamification.adventure_checkpoints FOR EACH ROW EXECUTE FUNCTION gamification.guard_assessment_mapping();


--
-- TOC entry 7968 (class 2620 OID 20993)
-- Name: treasure_gates trg_gate_mapping_guard; Type: TRIGGER; Schema: gamification; Owner: -
--

CREATE TRIGGER trg_gate_mapping_guard BEFORE INSERT OR UPDATE OF final_assessment_id ON gamification.treasure_gates FOR EACH ROW EXECUTE FUNCTION gamification.guard_assessment_mapping();


--
-- TOC entry 7970 (class 2620 OID 21003)
-- Name: badges trg_protect_adventure_badges; Type: TRIGGER; Schema: gamification; Owner: -
--

CREATE TRIGGER trg_protect_adventure_badges BEFORE INSERT OR DELETE OR UPDATE ON gamification.badges FOR EACH ROW EXECUTE FUNCTION gamification.protect_adventure_configuration();


--
-- TOC entry 7966 (class 2620 OID 21000)
-- Name: adventure_checkpoints trg_protect_adventure_checkpoints; Type: TRIGGER; Schema: gamification; Owner: -
--

CREATE TRIGGER trg_protect_adventure_checkpoints BEFORE INSERT OR DELETE OR UPDATE ON gamification.adventure_checkpoints FOR EACH ROW EXECUTE FUNCTION gamification.protect_adventure_configuration();


--
-- TOC entry 7964 (class 2620 OID 20999)
-- Name: adventure_paths trg_protect_adventure_paths; Type: TRIGGER; Schema: gamification; Owner: -
--

CREATE TRIGGER trg_protect_adventure_paths BEFORE INSERT OR DELETE OR UPDATE ON gamification.adventure_paths FOR EACH ROW EXECUTE FUNCTION gamification.protect_adventure_configuration();


--
-- TOC entry 7962 (class 2620 OID 20997)
-- Name: adventures trg_protect_published_adventure; Type: TRIGGER; Schema: gamification; Owner: -
--

CREATE TRIGGER trg_protect_published_adventure BEFORE DELETE OR UPDATE ON gamification.adventures FOR EACH ROW EXECUTE FUNCTION gamification.protect_published_adventure();


--
-- TOC entry 7969 (class 2620 OID 21002)
-- Name: treasure_gates trg_protect_treasure_gates; Type: TRIGGER; Schema: gamification; Owner: -
--

CREATE TRIGGER trg_protect_treasure_gates BEFORE INSERT OR DELETE OR UPDATE ON gamification.treasure_gates FOR EACH ROW EXECUTE FUNCTION gamification.protect_adventure_configuration();


--
-- TOC entry 7967 (class 2620 OID 21001)
-- Name: unit_keys trg_protect_unit_keys; Type: TRIGGER; Schema: gamification; Owner: -
--

CREATE TRIGGER trg_protect_unit_keys BEFORE INSERT OR DELETE OR UPDATE ON gamification.unit_keys FOR EACH ROW EXECUTE FUNCTION gamification.protect_adventure_configuration();


--
-- TOC entry 7963 (class 2620 OID 20995)
-- Name: adventures trg_validate_adventure_publication; Type: TRIGGER; Schema: gamification; Owner: -
--

CREATE TRIGGER trg_validate_adventure_publication AFTER INSERT OR UPDATE ON gamification.adventures FOR EACH ROW WHEN (((new.status)::text = 'PUBLISHED'::text)) EXECUTE FUNCTION gamification.validate_adventure_publication();


--
-- TOC entry 7923 (class 2620 OID 20484)
-- Name: user_roles trg_audit_user_roles; Type: TRIGGER; Schema: identity; Owner: -
--

CREATE TRIGGER trg_audit_user_roles AFTER INSERT OR DELETE OR UPDATE ON identity.user_roles FOR EACH ROW EXECUTE FUNCTION audit.log_database_changes();


--
-- TOC entry 7922 (class 2620 OID 20490)
-- Name: users trg_lms_updated_at; Type: TRIGGER; Schema: identity; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON identity.users FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7932 (class 2620 OID 20499)
-- Name: content_translations trg_lms_updated_at; Type: TRIGGER; Schema: learning; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON learning.content_translations FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7931 (class 2620 OID 20498)
-- Name: lesson_contents trg_lms_updated_at; Type: TRIGGER; Schema: learning; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON learning.lesson_contents FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7930 (class 2620 OID 20496)
-- Name: lessons trg_lms_updated_at; Type: TRIGGER; Schema: learning; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON learning.lessons FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7936 (class 2620 OID 20503)
-- Name: student_chapter_progress trg_lms_updated_at; Type: TRIGGER; Schema: learning; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON learning.student_chapter_progress FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7934 (class 2620 OID 20500)
-- Name: student_lesson_progress trg_lms_updated_at; Type: TRIGGER; Schema: learning; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON learning.student_lesson_progress FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7938 (class 2620 OID 20502)
-- Name: student_notes trg_lms_updated_at; Type: TRIGGER; Schema: learning; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON learning.student_notes FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7935 (class 2620 OID 20501)
-- Name: student_topic_progress trg_lms_updated_at; Type: TRIGGER; Schema: learning; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON learning.student_topic_progress FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7933 (class 2620 OID 20497)
-- Name: video_metadata trg_lms_updated_at; Type: TRIGGER; Schema: learning; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON learning.video_metadata FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7937 (class 2620 OID 20504)
-- Name: video_watch_history trg_lms_updated_at; Type: TRIGGER; Schema: learning; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON learning.video_watch_history FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7975 (class 2620 OID 22339)
-- Name: revision_summaries trg_revision_summary_updated; Type: TRIGGER; Schema: learning; Owner: -
--

CREATE TRIGGER trg_revision_summary_updated BEFORE UPDATE ON learning.revision_summaries FOR EACH ROW EXECUTE FUNCTION ai_content.update_multimedia_timestamp();


--
-- TOC entry 7976 (class 2620 OID 22292)
-- Name: revision_summaries trg_validate_revision_summary_scope; Type: TRIGGER; Schema: learning; Owner: -
--

CREATE TRIGGER trg_validate_revision_summary_scope BEFORE INSERT OR UPDATE ON learning.revision_summaries FOR EACH ROW EXECUTE FUNCTION learning.validate_revision_summary_scope();


--
-- TOC entry 7952 (class 2620 OID 20481)
-- Name: student_chapter_access trg_audit_chapter_access; Type: TRIGGER; Schema: progression; Owner: -
--

CREATE TRIGGER trg_audit_chapter_access AFTER INSERT OR DELETE OR UPDATE ON progression.student_chapter_access FOR EACH ROW EXECUTE FUNCTION audit.log_database_changes();


--
-- TOC entry 7955 (class 2620 OID 20482)
-- Name: faculty_overrides trg_audit_faculty_overrides; Type: TRIGGER; Schema: progression; Owner: -
--

CREATE TRIGGER trg_audit_faculty_overrides AFTER INSERT OR DELETE OR UPDATE ON progression.faculty_overrides FOR EACH ROW EXECUTE FUNCTION audit.log_database_changes();


--
-- TOC entry 7950 (class 2620 OID 20512)
-- Name: progression_policies trg_lms_updated_at; Type: TRIGGER; Schema: progression; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON progression.progression_policies FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7953 (class 2620 OID 20513)
-- Name: student_chapter_access trg_lms_updated_at; Type: TRIGGER; Schema: progression; Owner: -
--

CREATE TRIGGER trg_lms_updated_at BEFORE UPDATE ON progression.student_chapter_access FOR EACH ROW EXECUTE FUNCTION audit.set_updated_at();


--
-- TOC entry 7954 (class 2620 OID 20523)
-- Name: student_chapter_access trg_notify_chapter_unlock; Type: TRIGGER; Schema: progression; Owner: -
--

CREATE TRIGGER trg_notify_chapter_unlock AFTER UPDATE OF access_status ON progression.student_chapter_access FOR EACH ROW EXECUTE FUNCTION progression.notify_chapter_unlock();


--
-- TOC entry 7951 (class 2620 OID 18788)
-- Name: chapter_prerequisites trg_validate_chapter_prerequisite; Type: TRIGGER; Schema: progression; Owner: -
--

CREATE TRIGGER trg_validate_chapter_prerequisite BEFORE INSERT OR UPDATE ON progression.chapter_prerequisites FOR EACH ROW EXECUTE FUNCTION progression.validate_chapter_prerequisite();


--
-- TOC entry 7566 (class 2606 OID 16915)
-- Name: academic_years academic_years_school_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.academic_years
    ADD CONSTRAINT academic_years_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7572 (class 2606 OID 16992)
-- Name: board_versions board_versions_board_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.board_versions
    ADD CONSTRAINT board_versions_board_id_fkey FOREIGN KEY (board_id) REFERENCES academic.boards(board_id);


--
-- TOC entry 7593 (class 2606 OID 17306)
-- Name: chapters chapters_syllabus_version_id_unit_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.chapters
    ADD CONSTRAINT chapters_syllabus_version_id_unit_id_fkey FOREIGN KEY (syllabus_version_id, unit_id) REFERENCES academic.units(syllabus_version_id, unit_id);


--
-- TOC entry 7584 (class 2606 OID 17170)
-- Name: class_subjects class_subjects_board_version_id_class_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.class_subjects
    ADD CONSTRAINT class_subjects_board_version_id_class_id_fkey FOREIGN KEY (board_version_id, class_id) REFERENCES academic.classes(board_version_id, class_id);


--
-- TOC entry 7585 (class 2606 OID 17165)
-- Name: class_subjects class_subjects_board_version_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.class_subjects
    ADD CONSTRAINT class_subjects_board_version_id_fkey FOREIGN KEY (board_version_id) REFERENCES academic.board_versions(board_version_id);


--
-- TOC entry 7586 (class 2606 OID 17175)
-- Name: class_subjects class_subjects_board_version_id_subject_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.class_subjects
    ADD CONSTRAINT class_subjects_board_version_id_subject_id_fkey FOREIGN KEY (board_version_id, subject_id) REFERENCES academic.subjects(board_version_id, subject_id);


--
-- TOC entry 7573 (class 2606 OID 17016)
-- Name: classes classes_board_version_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.classes
    ADD CONSTRAINT classes_board_version_id_fkey FOREIGN KEY (board_version_id) REFERENCES academic.board_versions(board_version_id);


--
-- TOC entry 7595 (class 2606 OID 17371)
-- Name: learning_outcomes learning_outcomes_topic_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.learning_outcomes
    ADD CONSTRAINT learning_outcomes_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7575 (class 2606 OID 17082)
-- Name: sections sections_academic_year_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.sections
    ADD CONSTRAINT sections_academic_year_id_fkey FOREIGN KEY (academic_year_id) REFERENCES academic.academic_years(academic_year_id);


--
-- TOC entry 7576 (class 2606 OID 17077)
-- Name: sections sections_campus_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.sections
    ADD CONSTRAINT sections_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES school.campuses(campus_id);


--
-- TOC entry 7577 (class 2606 OID 17087)
-- Name: sections sections_class_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.sections
    ADD CONSTRAINT sections_class_id_fkey FOREIGN KEY (class_id) REFERENCES academic.classes(class_id);


--
-- TOC entry 7578 (class 2606 OID 17107)
-- Name: sections sections_class_id_stream_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.sections
    ADD CONSTRAINT sections_class_id_stream_id_fkey FOREIGN KEY (class_id, stream_id) REFERENCES academic.streams(class_id, stream_id);


--
-- TOC entry 7579 (class 2606 OID 17097)
-- Name: sections sections_school_id_academic_year_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.sections
    ADD CONSTRAINT sections_school_id_academic_year_id_fkey FOREIGN KEY (school_id, academic_year_id) REFERENCES academic.academic_years(school_id, academic_year_id);


--
-- TOC entry 7580 (class 2606 OID 17102)
-- Name: sections sections_school_id_campus_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.sections
    ADD CONSTRAINT sections_school_id_campus_id_fkey FOREIGN KEY (school_id, campus_id) REFERENCES school.campuses(school_id, campus_id);


--
-- TOC entry 7581 (class 2606 OID 17072)
-- Name: sections sections_school_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.sections
    ADD CONSTRAINT sections_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7582 (class 2606 OID 17092)
-- Name: sections sections_stream_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.sections
    ADD CONSTRAINT sections_stream_id_fkey FOREIGN KEY (stream_id) REFERENCES academic.streams(stream_id);


--
-- TOC entry 7587 (class 2606 OID 17203)
-- Name: stream_subjects stream_subjects_class_id_class_subject_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.stream_subjects
    ADD CONSTRAINT stream_subjects_class_id_class_subject_id_fkey FOREIGN KEY (class_id, class_subject_id) REFERENCES academic.class_subjects(class_id, class_subject_id);


--
-- TOC entry 7588 (class 2606 OID 17198)
-- Name: stream_subjects stream_subjects_class_id_stream_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.stream_subjects
    ADD CONSTRAINT stream_subjects_class_id_stream_id_fkey FOREIGN KEY (class_id, stream_id) REFERENCES academic.streams(class_id, stream_id);


--
-- TOC entry 7574 (class 2606 OID 17041)
-- Name: streams streams_class_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.streams
    ADD CONSTRAINT streams_class_id_fkey FOREIGN KEY (class_id) REFERENCES academic.classes(class_id);


--
-- TOC entry 7583 (class 2606 OID 17135)
-- Name: subjects subjects_board_version_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.subjects
    ADD CONSTRAINT subjects_board_version_id_fkey FOREIGN KEY (board_version_id) REFERENCES academic.board_versions(board_version_id);


--
-- TOC entry 7589 (class 2606 OID 17242)
-- Name: syllabus_versions syllabus_versions_approved_by_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.syllabus_versions
    ADD CONSTRAINT syllabus_versions_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7590 (class 2606 OID 17232)
-- Name: syllabus_versions syllabus_versions_class_subject_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.syllabus_versions
    ADD CONSTRAINT syllabus_versions_class_subject_id_fkey FOREIGN KEY (class_subject_id) REFERENCES academic.class_subjects(class_subject_id);


--
-- TOC entry 7591 (class 2606 OID 17237)
-- Name: syllabus_versions syllabus_versions_created_by_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.syllabus_versions
    ADD CONSTRAINT syllabus_versions_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7594 (class 2606 OID 17339)
-- Name: topics topics_chapter_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.topics
    ADD CONSTRAINT topics_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES academic.chapters(chapter_id);


--
-- TOC entry 7592 (class 2606 OID 17272)
-- Name: units units_syllabus_version_id_fkey; Type: FK CONSTRAINT; Schema: academic; Owner: -
--

ALTER TABLE ONLY academic.units
    ADD CONSTRAINT units_syllabus_version_id_fkey FOREIGN KEY (syllabus_version_id) REFERENCES academic.syllabus_versions(syllabus_version_id);


--
-- TOC entry 7772 (class 2606 OID 19801)
-- Name: ai_content_reviews ai_content_reviews_generated_content_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_content_reviews
    ADD CONSTRAINT ai_content_reviews_generated_content_id_fkey FOREIGN KEY (generated_content_id) REFERENCES ai_content.generated_contents(generated_content_id);


--
-- TOC entry 7773 (class 2606 OID 19806)
-- Name: ai_content_reviews ai_content_reviews_reviewer_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_content_reviews
    ADD CONSTRAINT ai_content_reviews_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7782 (class 2606 OID 19904)
-- Name: ai_tutor_messages ai_tutor_messages_tutor_session_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_tutor_messages
    ADD CONSTRAINT ai_tutor_messages_tutor_session_id_fkey FOREIGN KEY (tutor_session_id) REFERENCES ai_content.ai_tutor_sessions(tutor_session_id);


--
-- TOC entry 7779 (class 2606 OID 19875)
-- Name: ai_tutor_sessions ai_tutor_sessions_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_tutor_sessions
    ADD CONSTRAINT ai_tutor_sessions_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7780 (class 2606 OID 19880)
-- Name: ai_tutor_sessions ai_tutor_sessions_model_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_tutor_sessions
    ADD CONSTRAINT ai_tutor_sessions_model_id_fkey FOREIGN KEY (model_id) REFERENCES ai_content.ai_models(model_id);


--
-- TOC entry 7781 (class 2606 OID 19885)
-- Name: ai_tutor_sessions ai_tutor_sessions_topic_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_tutor_sessions
    ADD CONSTRAINT ai_tutor_sessions_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7774 (class 2606 OID 19825)
-- Name: ai_usage_logs ai_usage_logs_generation_request_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_usage_logs
    ADD CONSTRAINT ai_usage_logs_generation_request_id_fkey FOREIGN KEY (generation_request_id) REFERENCES ai_content.generation_requests(generation_request_id);


--
-- TOC entry 7775 (class 2606 OID 19830)
-- Name: ai_usage_logs ai_usage_logs_model_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.ai_usage_logs
    ADD CONSTRAINT ai_usage_logs_model_id_fkey FOREIGN KEY (model_id) REFERENCES ai_content.ai_models(model_id);


--
-- TOC entry 7851 (class 2606 OID 21293)
-- Name: document_extractions document_extractions_document_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.document_extractions
    ADD CONSTRAINT document_extractions_document_id_fkey FOREIGN KEY (document_id) REFERENCES ai_content.source_documents(document_id);


--
-- TOC entry 7770 (class 2606 OID 19780)
-- Name: generated_contents generated_contents_asset_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.generated_contents
    ADD CONSTRAINT generated_contents_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7771 (class 2606 OID 19775)
-- Name: generated_contents generated_contents_generation_request_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.generated_contents
    ADD CONSTRAINT generated_contents_generation_request_id_fkey FOREIGN KEY (generation_request_id) REFERENCES ai_content.generation_requests(generation_request_id);


--
-- TOC entry 7764 (class 2606 OID 19756)
-- Name: generation_requests generation_requests_chapter_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.generation_requests
    ADD CONSTRAINT generation_requests_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES academic.chapters(chapter_id);


--
-- TOC entry 7765 (class 2606 OID 19741)
-- Name: generation_requests generation_requests_model_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.generation_requests
    ADD CONSTRAINT generation_requests_model_id_fkey FOREIGN KEY (model_id) REFERENCES ai_content.ai_models(model_id);


--
-- TOC entry 7766 (class 2606 OID 19746)
-- Name: generation_requests generation_requests_prompt_template_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.generation_requests
    ADD CONSTRAINT generation_requests_prompt_template_id_fkey FOREIGN KEY (prompt_template_id) REFERENCES ai_content.prompt_templates(prompt_template_id);


--
-- TOC entry 7767 (class 2606 OID 19736)
-- Name: generation_requests generation_requests_requested_by_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.generation_requests
    ADD CONSTRAINT generation_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7768 (class 2606 OID 19751)
-- Name: generation_requests generation_requests_syllabus_version_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.generation_requests
    ADD CONSTRAINT generation_requests_syllabus_version_id_fkey FOREIGN KEY (syllabus_version_id) REFERENCES academic.syllabus_versions(syllabus_version_id);


--
-- TOC entry 7769 (class 2606 OID 19731)
-- Name: generation_requests generation_requests_tenant_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.generation_requests
    ADD CONSTRAINT generation_requests_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7763 (class 2606 OID 19711)
-- Name: prompt_templates prompt_templates_created_by_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.prompt_templates
    ADD CONSTRAINT prompt_templates_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7867 (class 2606 OID 21587)
-- Name: scene_audio_tracks scene_audio_tracks_audio_asset_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.scene_audio_tracks
    ADD CONSTRAINT scene_audio_tracks_audio_asset_id_fkey FOREIGN KEY (audio_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7868 (class 2606 OID 21577)
-- Name: scene_audio_tracks scene_audio_tracks_scene_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.scene_audio_tracks
    ADD CONSTRAINT scene_audio_tracks_scene_id_fkey FOREIGN KEY (scene_id) REFERENCES ai_content.video_scenes(scene_id);


--
-- TOC entry 7869 (class 2606 OID 21582)
-- Name: scene_audio_tracks scene_audio_tracks_voice_profile_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.scene_audio_tracks
    ADD CONSTRAINT scene_audio_tracks_voice_profile_id_fkey FOREIGN KEY (voice_profile_id) REFERENCES ai_content.voice_profiles(voice_profile_id);


--
-- TOC entry 7847 (class 2606 OID 21248)
-- Name: source_documents source_documents_asset_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.source_documents
    ADD CONSTRAINT source_documents_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7848 (class 2606 OID 21238)
-- Name: source_documents source_documents_tenant_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.source_documents
    ADD CONSTRAINT source_documents_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7849 (class 2606 OID 21253)
-- Name: source_documents source_documents_topic_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.source_documents
    ADD CONSTRAINT source_documents_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7850 (class 2606 OID 21243)
-- Name: source_documents source_documents_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.source_documents
    ADD CONSTRAINT source_documents_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7776 (class 2606 OID 19855)
-- Name: student_recommendations student_recommendations_chapter_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.student_recommendations
    ADD CONSTRAINT student_recommendations_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES academic.chapters(chapter_id);


--
-- TOC entry 7777 (class 2606 OID 19850)
-- Name: student_recommendations student_recommendations_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.student_recommendations
    ADD CONSTRAINT student_recommendations_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7778 (class 2606 OID 19860)
-- Name: student_recommendations student_recommendations_topic_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.student_recommendations
    ADD CONSTRAINT student_recommendations_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7854 (class 2606 OID 21442)
-- Name: video_generation_jobs video_generation_jobs_document_id_extraction_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_generation_jobs
    ADD CONSTRAINT video_generation_jobs_document_id_extraction_id_fkey FOREIGN KEY (document_id, extraction_id) REFERENCES ai_content.document_extractions(document_id, extraction_id);


--
-- TOC entry 7855 (class 2606 OID 21427)
-- Name: video_generation_jobs video_generation_jobs_final_video_asset_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_generation_jobs
    ADD CONSTRAINT video_generation_jobs_final_video_asset_id_fkey FOREIGN KEY (final_video_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7856 (class 2606 OID 21417)
-- Name: video_generation_jobs video_generation_jobs_lesson_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_generation_jobs
    ADD CONSTRAINT video_generation_jobs_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES learning.lessons(lesson_id);


--
-- TOC entry 7857 (class 2606 OID 21432)
-- Name: video_generation_jobs video_generation_jobs_published_content_version_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_generation_jobs
    ADD CONSTRAINT video_generation_jobs_published_content_version_id_fkey FOREIGN KEY (published_content_version_id) REFERENCES learning.content_versions(content_version_id);


--
-- TOC entry 7858 (class 2606 OID 21407)
-- Name: video_generation_jobs video_generation_jobs_requested_by_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_generation_jobs
    ADD CONSTRAINT video_generation_jobs_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7859 (class 2606 OID 21437)
-- Name: video_generation_jobs video_generation_jobs_tenant_id_document_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_generation_jobs
    ADD CONSTRAINT video_generation_jobs_tenant_id_document_id_fkey FOREIGN KEY (tenant_id, document_id) REFERENCES ai_content.source_documents(tenant_id, document_id);


--
-- TOC entry 7860 (class 2606 OID 21402)
-- Name: video_generation_jobs video_generation_jobs_tenant_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_generation_jobs
    ADD CONSTRAINT video_generation_jobs_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7861 (class 2606 OID 21412)
-- Name: video_generation_jobs video_generation_jobs_topic_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_generation_jobs
    ADD CONSTRAINT video_generation_jobs_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7862 (class 2606 OID 21422)
-- Name: video_generation_jobs video_generation_jobs_voice_profile_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_generation_jobs
    ADD CONSTRAINT video_generation_jobs_voice_profile_id_fkey FOREIGN KEY (voice_profile_id) REFERENCES ai_content.voice_profiles(voice_profile_id);


--
-- TOC entry 7870 (class 2606 OID 21642)
-- Name: video_render_jobs video_render_jobs_output_video_asset_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_render_jobs
    ADD CONSTRAINT video_render_jobs_output_video_asset_id_fkey FOREIGN KEY (output_video_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7871 (class 2606 OID 21652)
-- Name: video_render_jobs video_render_jobs_subtitle_asset_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_render_jobs
    ADD CONSTRAINT video_render_jobs_subtitle_asset_id_fkey FOREIGN KEY (subtitle_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7872 (class 2606 OID 21647)
-- Name: video_render_jobs video_render_jobs_thumbnail_asset_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_render_jobs
    ADD CONSTRAINT video_render_jobs_thumbnail_asset_id_fkey FOREIGN KEY (thumbnail_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7873 (class 2606 OID 21657)
-- Name: video_render_jobs video_render_jobs_video_job_id_script_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_render_jobs
    ADD CONSTRAINT video_render_jobs_video_job_id_script_id_fkey FOREIGN KEY (video_job_id, script_id) REFERENCES ai_content.video_scripts(video_job_id, script_id);


--
-- TOC entry 7865 (class 2606 OID 21529)
-- Name: video_scenes video_scenes_script_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_scenes
    ADD CONSTRAINT video_scenes_script_id_fkey FOREIGN KEY (script_id) REFERENCES ai_content.video_scripts(script_id);


--
-- TOC entry 7866 (class 2606 OID 21534)
-- Name: video_scenes video_scenes_visual_asset_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_scenes
    ADD CONSTRAINT video_scenes_visual_asset_id_fkey FOREIGN KEY (visual_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7863 (class 2606 OID 21489)
-- Name: video_scripts video_scripts_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_scripts
    ADD CONSTRAINT video_scripts_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7864 (class 2606 OID 21484)
-- Name: video_scripts video_scripts_video_job_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.video_scripts
    ADD CONSTRAINT video_scripts_video_job_id_fkey FOREIGN KEY (video_job_id) REFERENCES ai_content.video_generation_jobs(video_job_id);


--
-- TOC entry 7852 (class 2606 OID 21331)
-- Name: voice_profiles voice_profiles_preview_audio_asset_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.voice_profiles
    ADD CONSTRAINT voice_profiles_preview_audio_asset_id_fkey FOREIGN KEY (preview_audio_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7853 (class 2606 OID 21326)
-- Name: voice_profiles voice_profiles_tenant_id_fkey; Type: FK CONSTRAINT; Schema: ai_content; Owner: -
--

ALTER TABLE ONLY ai_content.voice_profiles
    ADD CONSTRAINT voice_profiles_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7804 (class 2606 OID 20307)
-- Name: learning_risk_flags learning_risk_flags_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.learning_risk_flags
    ADD CONSTRAINT learning_risk_flags_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7805 (class 2606 OID 20350)
-- Name: report_runs report_runs_output_asset_id_fkey; Type: FK CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.report_runs
    ADD CONSTRAINT report_runs_output_asset_id_fkey FOREIGN KEY (output_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7806 (class 2606 OID 20340)
-- Name: report_runs report_runs_report_definition_id_fkey; Type: FK CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.report_runs
    ADD CONSTRAINT report_runs_report_definition_id_fkey FOREIGN KEY (report_definition_id) REFERENCES analytics.report_definitions(report_definition_id);


--
-- TOC entry 7807 (class 2606 OID 20345)
-- Name: report_runs report_runs_requested_by_fkey; Type: FK CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.report_runs
    ADD CONSTRAINT report_runs_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7801 (class 2606 OID 20261)
-- Name: student_daily_metrics student_daily_metrics_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.student_daily_metrics
    ADD CONSTRAINT student_daily_metrics_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7802 (class 2606 OID 20287)
-- Name: student_subject_metrics student_subject_metrics_class_subject_id_fkey; Type: FK CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.student_subject_metrics
    ADD CONSTRAINT student_subject_metrics_class_subject_id_fkey FOREIGN KEY (class_subject_id) REFERENCES academic.class_subjects(class_subject_id);


--
-- TOC entry 7803 (class 2606 OID 20282)
-- Name: student_subject_metrics student_subject_metrics_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.student_subject_metrics
    ADD CONSTRAINT student_subject_metrics_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7667 (class 2606 OID 18457)
-- Name: answer_evaluations answer_evaluations_evaluated_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.answer_evaluations
    ADD CONSTRAINT answer_evaluations_evaluated_by_fkey FOREIGN KEY (evaluated_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7668 (class 2606 OID 18452)
-- Name: answer_evaluations answer_evaluations_student_answer_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.answer_evaluations
    ADD CONSTRAINT answer_evaluations_student_answer_id_fkey FOREIGN KEY (student_answer_id) REFERENCES assessment.student_answers(student_answer_id);


--
-- TOC entry 7662 (class 2606 OID 18366)
-- Name: assessment_attempts assessment_attempts_assessment_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_attempts
    ADD CONSTRAINT assessment_attempts_assessment_id_fkey FOREIGN KEY (assessment_id) REFERENCES assessment.assessments(assessment_id);


--
-- TOC entry 7663 (class 2606 OID 18371)
-- Name: assessment_attempts assessment_attempts_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_attempts
    ADD CONSTRAINT assessment_attempts_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7659 (class 2606 OID 18329)
-- Name: assessment_questions assessment_questions_assessment_id_assessment_section_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_questions
    ADD CONSTRAINT assessment_questions_assessment_id_assessment_section_id_fkey FOREIGN KEY (assessment_id, assessment_section_id) REFERENCES assessment.assessment_sections(assessment_id, assessment_section_id);


--
-- TOC entry 7660 (class 2606 OID 18319)
-- Name: assessment_questions assessment_questions_assessment_id_syllabus_version_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_questions
    ADD CONSTRAINT assessment_questions_assessment_id_syllabus_version_id_fkey FOREIGN KEY (assessment_id, syllabus_version_id) REFERENCES assessment.assessments(assessment_id, syllabus_version_id);


--
-- TOC entry 7661 (class 2606 OID 18324)
-- Name: assessment_questions assessment_questions_syllabus_version_id_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_questions
    ADD CONSTRAINT assessment_questions_syllabus_version_id_question_id_fkey FOREIGN KEY (syllabus_version_id, question_id) REFERENCES assessment.questions(syllabus_version_id, question_id);


--
-- TOC entry 7669 (class 2606 OID 18499)
-- Name: assessment_results assessment_results_attempt_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_results
    ADD CONSTRAINT assessment_results_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES assessment.assessment_attempts(attempt_id);


--
-- TOC entry 7670 (class 2606 OID 18504)
-- Name: assessment_results assessment_results_finalized_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_results
    ADD CONSTRAINT assessment_results_finalized_by_fkey FOREIGN KEY (finalized_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7658 (class 2606 OID 18286)
-- Name: assessment_sections assessment_sections_assessment_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessment_sections
    ADD CONSTRAINT assessment_sections_assessment_id_fkey FOREIGN KEY (assessment_id) REFERENCES assessment.assessments(assessment_id);


--
-- TOC entry 7652 (class 2606 OID 18254)
-- Name: assessments assessments_created_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessments
    ADD CONSTRAINT assessments_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7653 (class 2606 OID 18249)
-- Name: assessments assessments_school_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessments
    ADD CONSTRAINT assessments_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7654 (class 2606 OID 18259)
-- Name: assessments assessments_syllabus_version_id_chapter_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessments
    ADD CONSTRAINT assessments_syllabus_version_id_chapter_id_fkey FOREIGN KEY (syllabus_version_id, chapter_id) REFERENCES academic.chapters(syllabus_version_id, chapter_id);


--
-- TOC entry 7655 (class 2606 OID 18244)
-- Name: assessments assessments_syllabus_version_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessments
    ADD CONSTRAINT assessments_syllabus_version_id_fkey FOREIGN KEY (syllabus_version_id) REFERENCES academic.syllabus_versions(syllabus_version_id);


--
-- TOC entry 7656 (class 2606 OID 20561)
-- Name: assessments assessments_topic_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessments
    ADD CONSTRAINT assessments_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7657 (class 2606 OID 20566)
-- Name: assessments assessments_unit_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.assessments
    ADD CONSTRAINT assessments_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES academic.units(unit_id);


--
-- TOC entry 7842 (class 2606 OID 21080)
-- Name: interactive_question_configs interactive_question_configs_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.interactive_question_configs
    ADD CONSTRAINT interactive_question_configs_question_id_fkey FOREIGN KEY (question_id) REFERENCES assessment.questions(question_id) ON DELETE CASCADE;


--
-- TOC entry 7918 (class 2606 OID 22273)
-- Name: paper_processing_jobs paper_processing_jobs_paper_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.paper_processing_jobs
    ADD CONSTRAINT paper_processing_jobs_paper_id_fkey FOREIGN KEY (paper_id) REFERENCES assessment.previous_year_papers(paper_id);


--
-- TOC entry 7919 (class 2606 OID 22278)
-- Name: paper_processing_jobs paper_processing_jobs_requested_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.paper_processing_jobs
    ADD CONSTRAINT paper_processing_jobs_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7894 (class 2606 OID 21988)
-- Name: previous_year_papers previous_year_papers_class_subject_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_papers
    ADD CONSTRAINT previous_year_papers_class_subject_id_fkey FOREIGN KEY (class_subject_id) REFERENCES academic.class_subjects(class_subject_id);


--
-- TOC entry 7895 (class 2606 OID 21998)
-- Name: previous_year_papers previous_year_papers_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_papers
    ADD CONSTRAINT previous_year_papers_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7896 (class 2606 OID 21983)
-- Name: previous_year_papers previous_year_papers_school_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_papers
    ADD CONSTRAINT previous_year_papers_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7897 (class 2606 OID 21978)
-- Name: previous_year_papers previous_year_papers_tenant_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_papers
    ADD CONSTRAINT previous_year_papers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7898 (class 2606 OID 22003)
-- Name: previous_year_papers previous_year_papers_tenant_id_source_document_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_papers
    ADD CONSTRAINT previous_year_papers_tenant_id_source_document_id_fkey FOREIGN KEY (tenant_id, source_document_id) REFERENCES ai_content.source_documents(tenant_id, document_id);


--
-- TOC entry 7899 (class 2606 OID 21993)
-- Name: previous_year_papers previous_year_papers_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_papers
    ADD CONSTRAINT previous_year_papers_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7905 (class 2606 OID 22099)
-- Name: previous_year_question_mappings previous_year_question_mappings_chapter_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_question_mappings
    ADD CONSTRAINT previous_year_question_mappings_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES academic.chapters(chapter_id);


--
-- TOC entry 7906 (class 2606 OID 22084)
-- Name: previous_year_question_mappings previous_year_question_mappings_previous_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_question_mappings
    ADD CONSTRAINT previous_year_question_mappings_previous_question_id_fkey FOREIGN KEY (previous_question_id) REFERENCES assessment.previous_year_questions(previous_question_id);


--
-- TOC entry 7907 (class 2606 OID 22089)
-- Name: previous_year_question_mappings previous_year_question_mappings_syllabus_version_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_question_mappings
    ADD CONSTRAINT previous_year_question_mappings_syllabus_version_id_fkey FOREIGN KEY (syllabus_version_id) REFERENCES academic.syllabus_versions(syllabus_version_id);


--
-- TOC entry 7908 (class 2606 OID 22104)
-- Name: previous_year_question_mappings previous_year_question_mappings_topic_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_question_mappings
    ADD CONSTRAINT previous_year_question_mappings_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7909 (class 2606 OID 22094)
-- Name: previous_year_question_mappings previous_year_question_mappings_unit_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_question_mappings
    ADD CONSTRAINT previous_year_question_mappings_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES academic.units(unit_id);


--
-- TOC entry 7910 (class 2606 OID 22109)
-- Name: previous_year_question_mappings previous_year_question_mappings_verified_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_question_mappings
    ADD CONSTRAINT previous_year_question_mappings_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7900 (class 2606 OID 22047)
-- Name: previous_year_questions previous_year_questions_linked_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_questions
    ADD CONSTRAINT previous_year_questions_linked_question_id_fkey FOREIGN KEY (linked_question_id) REFERENCES assessment.questions(question_id);


--
-- TOC entry 7901 (class 2606 OID 22037)
-- Name: previous_year_questions previous_year_questions_paper_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_questions
    ADD CONSTRAINT previous_year_questions_paper_id_fkey FOREIGN KEY (paper_id) REFERENCES assessment.previous_year_papers(paper_id);


--
-- TOC entry 7902 (class 2606 OID 22052)
-- Name: previous_year_questions previous_year_questions_question_asset_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_questions
    ADD CONSTRAINT previous_year_questions_question_asset_id_fkey FOREIGN KEY (question_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7903 (class 2606 OID 22042)
-- Name: previous_year_questions previous_year_questions_question_type_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_questions
    ADD CONSTRAINT previous_year_questions_question_type_id_fkey FOREIGN KEY (question_type_id) REFERENCES assessment.question_types(question_type_id);


--
-- TOC entry 7904 (class 2606 OID 22057)
-- Name: previous_year_questions previous_year_questions_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.previous_year_questions
    ADD CONSTRAINT previous_year_questions_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7648 (class 2606 OID 18181)
-- Name: question_answer_keys question_answer_keys_created_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_answer_keys
    ADD CONSTRAINT question_answer_keys_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7649 (class 2606 OID 18176)
-- Name: question_answer_keys question_answer_keys_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_answer_keys
    ADD CONSTRAINT question_answer_keys_question_id_fkey FOREIGN KEY (question_id) REFERENCES assessment.questions(question_id);


--
-- TOC entry 7635 (class 2606 OID 18039)
-- Name: question_banks question_banks_created_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_banks
    ADD CONSTRAINT question_banks_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7636 (class 2606 OID 18029)
-- Name: question_banks question_banks_syllabus_version_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_banks
    ADD CONSTRAINT question_banks_syllabus_version_id_fkey FOREIGN KEY (syllabus_version_id) REFERENCES academic.syllabus_versions(syllabus_version_id);


--
-- TOC entry 7637 (class 2606 OID 18034)
-- Name: question_banks question_banks_tenant_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_banks
    ADD CONSTRAINT question_banks_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7917 (class 2606 OID 22229)
-- Name: question_frequency_statistics question_frequency_statistics_similarity_group_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_frequency_statistics
    ADD CONSTRAINT question_frequency_statistics_similarity_group_id_fkey FOREIGN KEY (similarity_group_id) REFERENCES assessment.question_similarity_groups(similarity_group_id);


--
-- TOC entry 7844 (class 2606 OID 21154)
-- Name: question_hints question_hints_hint_asset_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_hints
    ADD CONSTRAINT question_hints_hint_asset_id_fkey FOREIGN KEY (hint_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7845 (class 2606 OID 21149)
-- Name: question_hints question_hints_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_hints
    ADD CONSTRAINT question_hints_question_id_fkey FOREIGN KEY (question_id) REFERENCES assessment.questions(question_id) ON DELETE CASCADE;


--
-- TOC entry 7846 (class 2606 OID 21180)
-- Name: question_interaction_events question_interaction_events_student_answer_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_interaction_events
    ADD CONSTRAINT question_interaction_events_student_answer_id_fkey FOREIGN KEY (student_answer_id) REFERENCES assessment.student_answers(student_answer_id) ON DELETE CASCADE;


--
-- TOC entry 7650 (class 2606 OID 18204)
-- Name: question_learning_outcomes question_learning_outcomes_learning_outcome_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_learning_outcomes
    ADD CONSTRAINT question_learning_outcomes_learning_outcome_id_fkey FOREIGN KEY (learning_outcome_id) REFERENCES academic.learning_outcomes(learning_outcome_id);


--
-- TOC entry 7651 (class 2606 OID 18199)
-- Name: question_learning_outcomes question_learning_outcomes_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_learning_outcomes
    ADD CONSTRAINT question_learning_outcomes_question_id_fkey FOREIGN KEY (question_id) REFERENCES assessment.questions(question_id);


--
-- TOC entry 7646 (class 2606 OID 18151)
-- Name: question_options question_options_option_asset_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_options
    ADD CONSTRAINT question_options_option_asset_id_fkey FOREIGN KEY (option_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7647 (class 2606 OID 18146)
-- Name: question_options question_options_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_options
    ADD CONSTRAINT question_options_question_id_fkey FOREIGN KEY (question_id) REFERENCES assessment.questions(question_id);


--
-- TOC entry 7843 (class 2606 OID 21119)
-- Name: question_scoring_rules question_scoring_rules_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_scoring_rules
    ADD CONSTRAINT question_scoring_rules_question_id_fkey FOREIGN KEY (question_id) REFERENCES assessment.questions(question_id) ON DELETE CASCADE;


--
-- TOC entry 7911 (class 2606 OID 22146)
-- Name: question_similarity_groups question_similarity_groups_class_subject_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_similarity_groups
    ADD CONSTRAINT question_similarity_groups_class_subject_id_fkey FOREIGN KEY (class_subject_id) REFERENCES academic.class_subjects(class_subject_id);


--
-- TOC entry 7912 (class 2606 OID 22151)
-- Name: question_similarity_groups question_similarity_groups_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_similarity_groups
    ADD CONSTRAINT question_similarity_groups_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7913 (class 2606 OID 22141)
-- Name: question_similarity_groups question_similarity_groups_tenant_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_similarity_groups
    ADD CONSTRAINT question_similarity_groups_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7914 (class 2606 OID 22182)
-- Name: question_similarity_members question_similarity_members_previous_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_similarity_members
    ADD CONSTRAINT question_similarity_members_previous_question_id_fkey FOREIGN KEY (previous_question_id) REFERENCES assessment.previous_year_questions(previous_question_id);


--
-- TOC entry 7915 (class 2606 OID 22177)
-- Name: question_similarity_members question_similarity_members_similarity_group_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_similarity_members
    ADD CONSTRAINT question_similarity_members_similarity_group_id_fkey FOREIGN KEY (similarity_group_id) REFERENCES assessment.question_similarity_groups(similarity_group_id);


--
-- TOC entry 7916 (class 2606 OID 22187)
-- Name: question_similarity_members question_similarity_members_verified_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.question_similarity_members
    ADD CONSTRAINT question_similarity_members_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7638 (class 2606 OID 18118)
-- Name: questions questions_chapter_id_topic_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.questions
    ADD CONSTRAINT questions_chapter_id_topic_id_fkey FOREIGN KEY (chapter_id, topic_id) REFERENCES academic.topics(chapter_id, topic_id);


--
-- TOC entry 7639 (class 2606 OID 18098)
-- Name: questions questions_created_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.questions
    ADD CONSTRAINT questions_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7640 (class 2606 OID 18093)
-- Name: questions questions_previous_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.questions
    ADD CONSTRAINT questions_previous_question_id_fkey FOREIGN KEY (previous_question_id) REFERENCES assessment.questions(question_id);


--
-- TOC entry 7641 (class 2606 OID 18088)
-- Name: questions questions_question_asset_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.questions
    ADD CONSTRAINT questions_question_asset_id_fkey FOREIGN KEY (question_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7642 (class 2606 OID 18108)
-- Name: questions questions_question_bank_id_syllabus_version_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.questions
    ADD CONSTRAINT questions_question_bank_id_syllabus_version_id_fkey FOREIGN KEY (question_bank_id, syllabus_version_id) REFERENCES assessment.question_banks(question_bank_id, syllabus_version_id);


--
-- TOC entry 7643 (class 2606 OID 18083)
-- Name: questions questions_question_type_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.questions
    ADD CONSTRAINT questions_question_type_id_fkey FOREIGN KEY (question_type_id) REFERENCES assessment.question_types(question_type_id);


--
-- TOC entry 7644 (class 2606 OID 18103)
-- Name: questions questions_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.questions
    ADD CONSTRAINT questions_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7645 (class 2606 OID 18113)
-- Name: questions questions_syllabus_version_id_chapter_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.questions
    ADD CONSTRAINT questions_syllabus_version_id_chapter_id_fkey FOREIGN KEY (syllabus_version_id, chapter_id) REFERENCES academic.chapters(syllabus_version_id, chapter_id);


--
-- TOC entry 7664 (class 2606 OID 18406)
-- Name: student_answers student_answers_answer_asset_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.student_answers
    ADD CONSTRAINT student_answers_answer_asset_id_fkey FOREIGN KEY (answer_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7665 (class 2606 OID 18416)
-- Name: student_answers student_answers_assessment_id_assessment_question_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.student_answers
    ADD CONSTRAINT student_answers_assessment_id_assessment_question_id_fkey FOREIGN KEY (assessment_id, assessment_question_id) REFERENCES assessment.assessment_questions(assessment_id, assessment_question_id);


--
-- TOC entry 7666 (class 2606 OID 18411)
-- Name: student_answers student_answers_assessment_id_attempt_id_fkey; Type: FK CONSTRAINT; Schema: assessment; Owner: -
--

ALTER TABLE ONLY assessment.student_answers
    ADD CONSTRAINT student_answers_assessment_id_attempt_id_fkey FOREIGN KEY (assessment_id, attempt_id) REFERENCES assessment.assessment_attempts(assessment_id, attempt_id);


--
-- TOC entry 7696 (class 2606 OID 18887)
-- Name: assignment_attachments assignment_attachments_asset_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_attachments
    ADD CONSTRAINT assignment_attachments_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7697 (class 2606 OID 18882)
-- Name: assignment_attachments assignment_attachments_assignment_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_attachments
    ADD CONSTRAINT assignment_attachments_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES assignment.assignments(assignment_id);


--
-- TOC entry 7707 (class 2606 OID 19045)
-- Name: assignment_extensions assignment_extensions_approved_by_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_extensions
    ADD CONSTRAINT assignment_extensions_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7708 (class 2606 OID 19035)
-- Name: assignment_extensions assignment_extensions_assignment_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_extensions
    ADD CONSTRAINT assignment_extensions_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES assignment.assignments(assignment_id);


--
-- TOC entry 7709 (class 2606 OID 19040)
-- Name: assignment_extensions assignment_extensions_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_extensions
    ADD CONSTRAINT assignment_extensions_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7702 (class 2606 OID 18968)
-- Name: assignment_grades assignment_grades_graded_by_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_grades
    ADD CONSTRAINT assignment_grades_graded_by_fkey FOREIGN KEY (graded_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7703 (class 2606 OID 18963)
-- Name: assignment_grades assignment_grades_submission_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_grades
    ADD CONSTRAINT assignment_grades_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES assignment.assignment_submissions(submission_id);


--
-- TOC entry 7704 (class 2606 OID 18988)
-- Name: assignment_rubrics assignment_rubrics_assignment_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_rubrics
    ADD CONSTRAINT assignment_rubrics_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES assignment.assignments(assignment_id);


--
-- TOC entry 7698 (class 2606 OID 18912)
-- Name: assignment_submissions assignment_submissions_assignment_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_submissions
    ADD CONSTRAINT assignment_submissions_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES assignment.assignments(assignment_id);


--
-- TOC entry 7699 (class 2606 OID 18917)
-- Name: assignment_submissions assignment_submissions_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignment_submissions
    ADD CONSTRAINT assignment_submissions_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7691 (class 2606 OID 18860)
-- Name: assignments assignments_chapter_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignments
    ADD CONSTRAINT assignments_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES academic.chapters(chapter_id);


--
-- TOC entry 7692 (class 2606 OID 18855)
-- Name: assignments assignments_class_subject_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignments
    ADD CONSTRAINT assignments_class_subject_id_fkey FOREIGN KEY (class_subject_id) REFERENCES academic.class_subjects(class_subject_id);


--
-- TOC entry 7693 (class 2606 OID 18865)
-- Name: assignments assignments_created_by_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignments
    ADD CONSTRAINT assignments_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7694 (class 2606 OID 18845)
-- Name: assignments assignments_school_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignments
    ADD CONSTRAINT assignments_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7695 (class 2606 OID 18850)
-- Name: assignments assignments_section_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.assignments
    ADD CONSTRAINT assignments_section_id_fkey FOREIGN KEY (section_id) REFERENCES academic.sections(section_id);


--
-- TOC entry 7705 (class 2606 OID 19008)
-- Name: rubric_scores rubric_scores_rubric_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.rubric_scores
    ADD CONSTRAINT rubric_scores_rubric_id_fkey FOREIGN KEY (rubric_id) REFERENCES assignment.assignment_rubrics(rubric_id);


--
-- TOC entry 7706 (class 2606 OID 19013)
-- Name: rubric_scores rubric_scores_submission_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.rubric_scores
    ADD CONSTRAINT rubric_scores_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES assignment.assignment_submissions(submission_id);


--
-- TOC entry 7700 (class 2606 OID 18939)
-- Name: submission_attachments submission_attachments_asset_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.submission_attachments
    ADD CONSTRAINT submission_attachments_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7701 (class 2606 OID 18934)
-- Name: submission_attachments submission_attachments_submission_id_fkey; Type: FK CONSTRAINT; Schema: assignment; Owner: -
--

ALTER TABLE ONLY assignment.submission_attachments
    ADD CONSTRAINT submission_attachments_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES assignment.assignment_submissions(submission_id);


--
-- TOC entry 7719 (class 2606 OID 19164)
-- Name: attendance_corrections attendance_corrections_attendance_record_id_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_corrections
    ADD CONSTRAINT attendance_corrections_attendance_record_id_fkey FOREIGN KEY (attendance_record_id) REFERENCES attendance.attendance_records(attendance_record_id);


--
-- TOC entry 7720 (class 2606 OID 19169)
-- Name: attendance_corrections attendance_corrections_corrected_by_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_corrections
    ADD CONSTRAINT attendance_corrections_corrected_by_fkey FOREIGN KEY (corrected_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7714 (class 2606 OID 19105)
-- Name: attendance_records attendance_records_attendance_session_id_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_records
    ADD CONSTRAINT attendance_records_attendance_session_id_fkey FOREIGN KEY (attendance_session_id) REFERENCES attendance.attendance_sessions(attendance_session_id);


--
-- TOC entry 7715 (class 2606 OID 19110)
-- Name: attendance_records attendance_records_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_records
    ADD CONSTRAINT attendance_records_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7710 (class 2606 OID 19079)
-- Name: attendance_sessions attendance_sessions_class_subject_id_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_sessions
    ADD CONSTRAINT attendance_sessions_class_subject_id_fkey FOREIGN KEY (class_subject_id) REFERENCES academic.class_subjects(class_subject_id);


--
-- TOC entry 7711 (class 2606 OID 19084)
-- Name: attendance_sessions attendance_sessions_recorded_by_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_sessions
    ADD CONSTRAINT attendance_sessions_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7712 (class 2606 OID 19069)
-- Name: attendance_sessions attendance_sessions_school_id_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_sessions
    ADD CONSTRAINT attendance_sessions_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7713 (class 2606 OID 19074)
-- Name: attendance_sessions attendance_sessions_section_id_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.attendance_sessions
    ADD CONSTRAINT attendance_sessions_section_id_fkey FOREIGN KEY (section_id) REFERENCES academic.sections(section_id);


--
-- TOC entry 7716 (class 2606 OID 19144)
-- Name: leave_requests leave_requests_approved_by_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.leave_requests
    ADD CONSTRAINT leave_requests_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7717 (class 2606 OID 19134)
-- Name: leave_requests leave_requests_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.leave_requests
    ADD CONSTRAINT leave_requests_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7718 (class 2606 OID 19139)
-- Name: leave_requests leave_requests_requested_by_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.leave_requests
    ADD CONSTRAINT leave_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7721 (class 2606 OID 19188)
-- Name: school_holidays school_holidays_school_id_fkey; Type: FK CONSTRAINT; Schema: attendance; Owner: -
--

ALTER TABLE ONLY attendance.school_holidays
    ADD CONSTRAINT school_holidays_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7808 (class 2606 OID 20392)
-- Name: activity_logs activity_logs_tenant_id_fkey; Type: FK CONSTRAINT; Schema: audit; Owner: -
--

ALTER TABLE ONLY audit.activity_logs
    ADD CONSTRAINT activity_logs_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7809 (class 2606 OID 20397)
-- Name: activity_logs activity_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: audit; Owner: -
--

ALTER TABLE ONLY audit.activity_logs
    ADD CONSTRAINT activity_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7812 (class 2606 OID 20463)
-- Name: data_access_logs data_access_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: audit; Owner: -
--

ALTER TABLE ONLY audit.data_access_logs
    ADD CONSTRAINT data_access_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7810 (class 2606 OID 20428)
-- Name: login_attempts login_attempts_user_id_fkey; Type: FK CONSTRAINT; Schema: audit; Owner: -
--

ALTER TABLE ONLY audit.login_attempts
    ADD CONSTRAINT login_attempts_user_id_fkey FOREIGN KEY (user_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7811 (class 2606 OID 20446)
-- Name: security_events security_events_user_id_fkey; Type: FK CONSTRAINT; Schema: audit; Owner: -
--

ALTER TABLE ONLY audit.security_events
    ADD CONSTRAINT security_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7797 (class 2606 OID 20156)
-- Name: invoice_items invoice_items_invoice_id_fkey; Type: FK CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.invoice_items
    ADD CONSTRAINT invoice_items_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES billing.invoices(invoice_id);


--
-- TOC entry 7795 (class 2606 OID 20134)
-- Name: invoices invoices_subscription_id_fkey; Type: FK CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.invoices
    ADD CONSTRAINT invoices_subscription_id_fkey FOREIGN KEY (subscription_id) REFERENCES billing.subscriptions(subscription_id);


--
-- TOC entry 7796 (class 2606 OID 20129)
-- Name: invoices invoices_tenant_id_fkey; Type: FK CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.invoices
    ADD CONSTRAINT invoices_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7798 (class 2606 OID 20177)
-- Name: payments payments_invoice_id_fkey; Type: FK CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.payments
    ADD CONSTRAINT payments_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES billing.invoices(invoice_id);


--
-- TOC entry 7792 (class 2606 OID 20068)
-- Name: plan_features plan_features_plan_id_fkey; Type: FK CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.plan_features
    ADD CONSTRAINT plan_features_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES billing.subscription_plans(plan_id);


--
-- TOC entry 7799 (class 2606 OID 20198)
-- Name: refunds refunds_payment_id_fkey; Type: FK CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.refunds
    ADD CONSTRAINT refunds_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES billing.payments(payment_id);


--
-- TOC entry 7793 (class 2606 OID 20096)
-- Name: subscriptions subscriptions_plan_id_fkey; Type: FK CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.subscriptions
    ADD CONSTRAINT subscriptions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES billing.subscription_plans(plan_id);


--
-- TOC entry 7794 (class 2606 OID 20091)
-- Name: subscriptions subscriptions_tenant_id_fkey; Type: FK CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.subscriptions
    ADD CONSTRAINT subscriptions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7800 (class 2606 OID 20218)
-- Name: usage_records usage_records_tenant_id_fkey; Type: FK CONSTRAINT; Schema: billing; Owner: -
--

ALTER TABLE ONLY billing.usage_records
    ADD CONSTRAINT usage_records_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7744 (class 2606 OID 19459)
-- Name: announcement_targets announcement_targets_announcement_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.announcement_targets
    ADD CONSTRAINT announcement_targets_announcement_id_fkey FOREIGN KEY (announcement_id) REFERENCES communication.announcements(announcement_id);


--
-- TOC entry 7745 (class 2606 OID 19464)
-- Name: announcement_targets announcement_targets_role_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.announcement_targets
    ADD CONSTRAINT announcement_targets_role_id_fkey FOREIGN KEY (role_id) REFERENCES identity.roles(role_id);


--
-- TOC entry 7746 (class 2606 OID 19469)
-- Name: announcement_targets announcement_targets_section_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.announcement_targets
    ADD CONSTRAINT announcement_targets_section_id_fkey FOREIGN KEY (section_id) REFERENCES academic.sections(section_id);


--
-- TOC entry 7747 (class 2606 OID 19474)
-- Name: announcement_targets announcement_targets_user_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.announcement_targets
    ADD CONSTRAINT announcement_targets_user_id_fkey FOREIGN KEY (user_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7742 (class 2606 OID 19445)
-- Name: announcements announcements_created_by_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.announcements
    ADD CONSTRAINT announcements_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7743 (class 2606 OID 19440)
-- Name: announcements announcements_school_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.announcements
    ADD CONSTRAINT announcements_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7752 (class 2606 OID 19552)
-- Name: conversation_members conversation_members_conversation_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.conversation_members
    ADD CONSTRAINT conversation_members_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES communication.conversations(conversation_id);


--
-- TOC entry 7753 (class 2606 OID 19557)
-- Name: conversation_members conversation_members_user_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.conversation_members
    ADD CONSTRAINT conversation_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7750 (class 2606 OID 19535)
-- Name: conversations conversations_created_by_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.conversations
    ADD CONSTRAINT conversations_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7751 (class 2606 OID 19530)
-- Name: conversations conversations_school_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.conversations
    ADD CONSTRAINT conversations_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7756 (class 2606 OID 19597)
-- Name: message_receipts message_receipts_message_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.message_receipts
    ADD CONSTRAINT message_receipts_message_id_fkey FOREIGN KEY (message_id) REFERENCES communication.messages(message_id);


--
-- TOC entry 7757 (class 2606 OID 19602)
-- Name: message_receipts message_receipts_user_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.message_receipts
    ADD CONSTRAINT message_receipts_user_id_fkey FOREIGN KEY (user_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7754 (class 2606 OID 19576)
-- Name: messages messages_asset_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.messages
    ADD CONSTRAINT messages_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7755 (class 2606 OID 19581)
-- Name: messages messages_conversation_id_sender_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.messages
    ADD CONSTRAINT messages_conversation_id_sender_id_fkey FOREIGN KEY (conversation_id, sender_id) REFERENCES communication.conversation_members(conversation_id, user_id);


--
-- TOC entry 7758 (class 2606 OID 19622)
-- Name: notification_deliveries notification_deliveries_notification_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.notification_deliveries
    ADD CONSTRAINT notification_deliveries_notification_id_fkey FOREIGN KEY (notification_id) REFERENCES communication.notifications(notification_id);


--
-- TOC entry 7749 (class 2606 OID 19514)
-- Name: notification_preferences notification_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.notification_preferences
    ADD CONSTRAINT notification_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7748 (class 2606 OID 19494)
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7761 (class 2606 OID 19671)
-- Name: support_ticket_replies support_ticket_replies_replied_by_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.support_ticket_replies
    ADD CONSTRAINT support_ticket_replies_replied_by_fkey FOREIGN KEY (replied_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7762 (class 2606 OID 19666)
-- Name: support_ticket_replies support_ticket_replies_ticket_id_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.support_ticket_replies
    ADD CONSTRAINT support_ticket_replies_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES communication.support_tickets(ticket_id);


--
-- TOC entry 7759 (class 2606 OID 19648)
-- Name: support_tickets support_tickets_assigned_to_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.support_tickets
    ADD CONSTRAINT support_tickets_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES identity.users(user_id);


--
-- TOC entry 7760 (class 2606 OID 19643)
-- Name: support_tickets support_tickets_created_by_fkey; Type: FK CONSTRAINT; Schema: communication; Owner: -
--

ALTER TABLE ONLY communication.support_tickets
    ADD CONSTRAINT support_tickets_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7818 (class 2606 OID 20706)
-- Name: adventure_checkpoints adventure_checkpoints_assessment_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_checkpoints
    ADD CONSTRAINT adventure_checkpoints_assessment_id_fkey FOREIGN KEY (assessment_id) REFERENCES assessment.assessments(assessment_id);


--
-- TOC entry 7819 (class 2606 OID 20696)
-- Name: adventure_checkpoints adventure_checkpoints_path_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_checkpoints
    ADD CONSTRAINT adventure_checkpoints_path_id_fkey FOREIGN KEY (path_id) REFERENCES gamification.adventure_paths(path_id);


--
-- TOC entry 7820 (class 2606 OID 20701)
-- Name: adventure_checkpoints adventure_checkpoints_topic_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_checkpoints
    ADD CONSTRAINT adventure_checkpoints_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7814 (class 2606 OID 20629)
-- Name: adventure_maps adventure_maps_adventure_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_maps
    ADD CONSTRAINT adventure_maps_adventure_id_fkey FOREIGN KEY (adventure_id) REFERENCES gamification.adventures(adventure_id);


--
-- TOC entry 7815 (class 2606 OID 20634)
-- Name: adventure_maps adventure_maps_background_asset_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_maps
    ADD CONSTRAINT adventure_maps_background_asset_id_fkey FOREIGN KEY (background_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7816 (class 2606 OID 20661)
-- Name: adventure_paths adventure_paths_adventure_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_paths
    ADD CONSTRAINT adventure_paths_adventure_id_fkey FOREIGN KEY (adventure_id) REFERENCES gamification.adventures(adventure_id);


--
-- TOC entry 7817 (class 2606 OID 20666)
-- Name: adventure_paths adventure_paths_unit_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventure_paths
    ADD CONSTRAINT adventure_paths_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES academic.units(unit_id);


--
-- TOC entry 7813 (class 2606 OID 20604)
-- Name: adventures adventures_syllabus_version_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.adventures
    ADD CONSTRAINT adventures_syllabus_version_id_fkey FOREIGN KEY (syllabus_version_id) REFERENCES academic.syllabus_versions(syllabus_version_id);


--
-- TOC entry 7835 (class 2606 OID 20888)
-- Name: badges badges_adventure_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.badges
    ADD CONSTRAINT badges_adventure_id_fkey FOREIGN KEY (adventure_id) REFERENCES gamification.adventures(adventure_id);


--
-- TOC entry 7836 (class 2606 OID 20893)
-- Name: badges badges_badge_asset_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.badges
    ADD CONSTRAINT badges_badge_asset_id_fkey FOREIGN KEY (badge_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7840 (class 2606 OID 20949)
-- Name: student_adventure_progress student_adventure_progress_adventure_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_adventure_progress
    ADD CONSTRAINT student_adventure_progress_adventure_id_fkey FOREIGN KEY (adventure_id) REFERENCES gamification.adventures(adventure_id);


--
-- TOC entry 7841 (class 2606 OID 20944)
-- Name: student_adventure_progress student_adventure_progress_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_adventure_progress
    ADD CONSTRAINT student_adventure_progress_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7837 (class 2606 OID 20917)
-- Name: student_badges student_badges_badge_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_badges
    ADD CONSTRAINT student_badges_badge_id_fkey FOREIGN KEY (badge_id) REFERENCES gamification.badges(badge_id);


--
-- TOC entry 7838 (class 2606 OID 20922)
-- Name: student_badges student_badges_earned_result_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_badges
    ADD CONSTRAINT student_badges_earned_result_id_fkey FOREIGN KEY (earned_result_id) REFERENCES assessment.assessment_results(result_id);


--
-- TOC entry 7839 (class 2606 OID 20912)
-- Name: student_badges student_badges_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_badges
    ADD CONSTRAINT student_badges_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7821 (class 2606 OID 20741)
-- Name: student_checkpoint_progress student_checkpoint_progress_checkpoint_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_checkpoint_progress
    ADD CONSTRAINT student_checkpoint_progress_checkpoint_id_fkey FOREIGN KEY (checkpoint_id) REFERENCES gamification.adventure_checkpoints(checkpoint_id);


--
-- TOC entry 7822 (class 2606 OID 20736)
-- Name: student_checkpoint_progress student_checkpoint_progress_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_checkpoint_progress
    ADD CONSTRAINT student_checkpoint_progress_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7823 (class 2606 OID 20746)
-- Name: student_checkpoint_progress student_checkpoint_progress_successful_result_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_checkpoint_progress
    ADD CONSTRAINT student_checkpoint_progress_successful_result_id_fkey FOREIGN KEY (successful_result_id) REFERENCES assessment.assessment_results(result_id);


--
-- TOC entry 7826 (class 2606 OID 20800)
-- Name: student_collected_keys student_collected_keys_earned_result_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_collected_keys
    ADD CONSTRAINT student_collected_keys_earned_result_id_fkey FOREIGN KEY (earned_result_id) REFERENCES assessment.assessment_results(result_id);


--
-- TOC entry 7827 (class 2606 OID 20790)
-- Name: student_collected_keys student_collected_keys_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_collected_keys
    ADD CONSTRAINT student_collected_keys_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7828 (class 2606 OID 20795)
-- Name: student_collected_keys student_collected_keys_key_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_collected_keys
    ADD CONSTRAINT student_collected_keys_key_id_fkey FOREIGN KEY (key_id) REFERENCES gamification.unit_keys(key_id);


--
-- TOC entry 7832 (class 2606 OID 20854)
-- Name: student_gate_access student_gate_access_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_gate_access
    ADD CONSTRAINT student_gate_access_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7833 (class 2606 OID 20859)
-- Name: student_gate_access student_gate_access_gate_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_gate_access
    ADD CONSTRAINT student_gate_access_gate_id_fkey FOREIGN KEY (gate_id) REFERENCES gamification.treasure_gates(gate_id);


--
-- TOC entry 7834 (class 2606 OID 20864)
-- Name: student_gate_access student_gate_access_successful_result_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.student_gate_access
    ADD CONSTRAINT student_gate_access_successful_result_id_fkey FOREIGN KEY (successful_result_id) REFERENCES assessment.assessment_results(result_id);


--
-- TOC entry 7829 (class 2606 OID 20824)
-- Name: treasure_gates treasure_gates_adventure_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.treasure_gates
    ADD CONSTRAINT treasure_gates_adventure_id_fkey FOREIGN KEY (adventure_id) REFERENCES gamification.adventures(adventure_id);


--
-- TOC entry 7830 (class 2606 OID 20829)
-- Name: treasure_gates treasure_gates_final_assessment_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.treasure_gates
    ADD CONSTRAINT treasure_gates_final_assessment_id_fkey FOREIGN KEY (final_assessment_id) REFERENCES assessment.assessments(assessment_id);


--
-- TOC entry 7831 (class 2606 OID 20834)
-- Name: treasure_gates treasure_gates_gate_asset_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.treasure_gates
    ADD CONSTRAINT treasure_gates_gate_asset_id_fkey FOREIGN KEY (gate_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7824 (class 2606 OID 20771)
-- Name: unit_keys unit_keys_key_asset_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.unit_keys
    ADD CONSTRAINT unit_keys_key_asset_id_fkey FOREIGN KEY (key_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7825 (class 2606 OID 20766)
-- Name: unit_keys unit_keys_path_id_fkey; Type: FK CONSTRAINT; Schema: gamification; Owner: -
--

ALTER TABLE ONLY gamification.unit_keys
    ADD CONSTRAINT unit_keys_path_id_fkey FOREIGN KEY (path_id) REFERENCES gamification.adventure_paths(path_id);


--
-- TOC entry 7559 (class 2606 OID 16804)
-- Name: role_permissions role_permissions_permission_id_fkey; Type: FK CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.role_permissions
    ADD CONSTRAINT role_permissions_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES identity.permissions(permission_id);


--
-- TOC entry 7560 (class 2606 OID 16799)
-- Name: role_permissions role_permissions_role_id_fkey; Type: FK CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.role_permissions
    ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES identity.roles(role_id);


--
-- TOC entry 7563 (class 2606 OID 16848)
-- Name: sessions sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.sessions
    ADD CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7561 (class 2606 OID 16828)
-- Name: user_roles user_roles_role_id_fkey; Type: FK CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.user_roles
    ADD CONSTRAINT user_roles_role_id_fkey FOREIGN KEY (role_id) REFERENCES identity.roles(role_id);


--
-- TOC entry 7562 (class 2606 OID 16823)
-- Name: user_roles user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7558 (class 2606 OID 16758)
-- Name: users users_tenant_id_fkey; Type: FK CONSTRAINT; Schema: identity; Owner: -
--

ALTER TABLE ONLY identity.users
    ADD CONSTRAINT users_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7625 (class 2606 OID 17868)
-- Name: bookmarks bookmarks_content_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.bookmarks
    ADD CONSTRAINT bookmarks_content_id_fkey FOREIGN KEY (content_id) REFERENCES learning.lesson_contents(content_id);


--
-- TOC entry 7626 (class 2606 OID 17863)
-- Name: bookmarks bookmarks_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.bookmarks
    ADD CONSTRAINT bookmarks_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7598 (class 2606 OID 17438)
-- Name: content_assets content_assets_tenant_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_assets
    ADD CONSTRAINT content_assets_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7599 (class 2606 OID 17443)
-- Name: content_assets content_assets_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_assets
    ADD CONSTRAINT content_assets_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7609 (class 2606 OID 17584)
-- Name: content_reviews content_reviews_content_version_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_reviews
    ADD CONSTRAINT content_reviews_content_version_id_fkey FOREIGN KEY (content_version_id) REFERENCES learning.content_versions(content_version_id);


--
-- TOC entry 7610 (class 2606 OID 17589)
-- Name: content_reviews content_reviews_reviewer_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_reviews
    ADD CONSTRAINT content_reviews_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7605 (class 2606 OID 17545)
-- Name: content_translations content_translations_content_version_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_translations
    ADD CONSTRAINT content_translations_content_version_id_fkey FOREIGN KEY (content_version_id) REFERENCES learning.content_versions(content_version_id);


--
-- TOC entry 7606 (class 2606 OID 17560)
-- Name: content_translations content_translations_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_translations
    ADD CONSTRAINT content_translations_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7607 (class 2606 OID 17550)
-- Name: content_translations content_translations_translated_asset_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_translations
    ADD CONSTRAINT content_translations_translated_asset_id_fkey FOREIGN KEY (translated_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7608 (class 2606 OID 17555)
-- Name: content_translations content_translations_translated_by_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_translations
    ADD CONSTRAINT content_translations_translated_by_fkey FOREIGN KEY (translated_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7602 (class 2606 OID 17510)
-- Name: content_versions content_versions_asset_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_versions
    ADD CONSTRAINT content_versions_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7603 (class 2606 OID 17505)
-- Name: content_versions content_versions_content_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_versions
    ADD CONSTRAINT content_versions_content_id_fkey FOREIGN KEY (content_id) REFERENCES learning.lesson_contents(content_id);


--
-- TOC entry 7604 (class 2606 OID 17515)
-- Name: content_versions content_versions_created_by_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.content_versions
    ADD CONSTRAINT content_versions_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7632 (class 2606 OID 17967)
-- Name: learning_activity_logs learning_activity_logs_content_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.learning_activity_logs
    ADD CONSTRAINT learning_activity_logs_content_id_fkey FOREIGN KEY (content_id) REFERENCES learning.lesson_contents(content_id);


--
-- TOC entry 7633 (class 2606 OID 17957)
-- Name: learning_activity_logs learning_activity_logs_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.learning_activity_logs
    ADD CONSTRAINT learning_activity_logs_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7634 (class 2606 OID 17962)
-- Name: learning_activity_logs learning_activity_logs_lesson_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.learning_activity_logs
    ADD CONSTRAINT learning_activity_logs_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES learning.lessons(lesson_id);


--
-- TOC entry 7600 (class 2606 OID 17474)
-- Name: lesson_contents lesson_contents_created_by_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.lesson_contents
    ADD CONSTRAINT lesson_contents_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7601 (class 2606 OID 17469)
-- Name: lesson_contents lesson_contents_lesson_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.lesson_contents
    ADD CONSTRAINT lesson_contents_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES learning.lessons(lesson_id);


--
-- TOC entry 7596 (class 2606 OID 17410)
-- Name: lessons lessons_created_by_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.lessons
    ADD CONSTRAINT lessons_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7597 (class 2606 OID 17405)
-- Name: lessons lessons_topic_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.lessons
    ADD CONSTRAINT lessons_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7888 (class 2606 OID 21882)
-- Name: revision_flashcards revision_flashcards_back_asset_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_flashcards
    ADD CONSTRAINT revision_flashcards_back_asset_id_fkey FOREIGN KEY (back_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7889 (class 2606 OID 21877)
-- Name: revision_flashcards revision_flashcards_front_asset_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_flashcards
    ADD CONSTRAINT revision_flashcards_front_asset_id_fkey FOREIGN KEY (front_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7890 (class 2606 OID 21872)
-- Name: revision_flashcards revision_flashcards_summary_version_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_flashcards
    ADD CONSTRAINT revision_flashcards_summary_version_id_fkey FOREIGN KEY (summary_version_id) REFERENCES learning.revision_summary_versions(summary_version_id);


--
-- TOC entry 7629 (class 2606 OID 17925)
-- Name: revision_history revision_history_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_history
    ADD CONSTRAINT revision_history_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7630 (class 2606 OID 17935)
-- Name: revision_history revision_history_recommended_by_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_history
    ADD CONSTRAINT revision_history_recommended_by_fkey FOREIGN KEY (recommended_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7631 (class 2606 OID 17930)
-- Name: revision_history revision_history_topic_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_history
    ADD CONSTRAINT revision_history_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7885 (class 2606 OID 21843)
-- Name: revision_key_points revision_key_points_asset_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_key_points
    ADD CONSTRAINT revision_key_points_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7886 (class 2606 OID 21838)
-- Name: revision_key_points revision_key_points_learning_outcome_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_key_points
    ADD CONSTRAINT revision_key_points_learning_outcome_id_fkey FOREIGN KEY (learning_outcome_id) REFERENCES academic.learning_outcomes(learning_outcome_id);


--
-- TOC entry 7887 (class 2606 OID 21833)
-- Name: revision_key_points revision_key_points_summary_version_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_key_points
    ADD CONSTRAINT revision_key_points_summary_version_id_fkey FOREIGN KEY (summary_version_id) REFERENCES learning.revision_summary_versions(summary_version_id);


--
-- TOC entry 7874 (class 2606 OID 21737)
-- Name: revision_summaries revision_summaries_chapter_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summaries
    ADD CONSTRAINT revision_summaries_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES academic.chapters(chapter_id);


--
-- TOC entry 7875 (class 2606 OID 21747)
-- Name: revision_summaries revision_summaries_created_by_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summaries
    ADD CONSTRAINT revision_summaries_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7876 (class 2606 OID 21727)
-- Name: revision_summaries revision_summaries_syllabus_version_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summaries
    ADD CONSTRAINT revision_summaries_syllabus_version_id_fkey FOREIGN KEY (syllabus_version_id) REFERENCES academic.syllabus_versions(syllabus_version_id);


--
-- TOC entry 7877 (class 2606 OID 21722)
-- Name: revision_summaries revision_summaries_tenant_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summaries
    ADD CONSTRAINT revision_summaries_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7878 (class 2606 OID 21742)
-- Name: revision_summaries revision_summaries_topic_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summaries
    ADD CONSTRAINT revision_summaries_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7879 (class 2606 OID 21732)
-- Name: revision_summaries revision_summaries_unit_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summaries
    ADD CONSTRAINT revision_summaries_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES academic.units(unit_id);


--
-- TOC entry 7880 (class 2606 OID 21794)
-- Name: revision_summary_versions revision_summary_versions_audio_asset_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summary_versions
    ADD CONSTRAINT revision_summary_versions_audio_asset_id_fkey FOREIGN KEY (audio_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7881 (class 2606 OID 21799)
-- Name: revision_summary_versions revision_summary_versions_created_by_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summary_versions
    ADD CONSTRAINT revision_summary_versions_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7882 (class 2606 OID 21804)
-- Name: revision_summary_versions revision_summary_versions_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summary_versions
    ADD CONSTRAINT revision_summary_versions_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7883 (class 2606 OID 21784)
-- Name: revision_summary_versions revision_summary_versions_summary_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summary_versions
    ADD CONSTRAINT revision_summary_versions_summary_id_fkey FOREIGN KEY (summary_id) REFERENCES learning.revision_summaries(summary_id);


--
-- TOC entry 7884 (class 2606 OID 21789)
-- Name: revision_summary_versions revision_summary_versions_visual_asset_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.revision_summary_versions
    ADD CONSTRAINT revision_summary_versions_visual_asset_id_fkey FOREIGN KEY (visual_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7619 (class 2606 OID 17769)
-- Name: student_chapter_progress student_chapter_progress_chapter_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_chapter_progress
    ADD CONSTRAINT student_chapter_progress_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES academic.chapters(chapter_id);


--
-- TOC entry 7620 (class 2606 OID 17764)
-- Name: student_chapter_progress student_chapter_progress_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_chapter_progress
    ADD CONSTRAINT student_chapter_progress_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7615 (class 2606 OID 17700)
-- Name: student_lesson_progress student_lesson_progress_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_lesson_progress
    ADD CONSTRAINT student_lesson_progress_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7616 (class 2606 OID 17705)
-- Name: student_lesson_progress student_lesson_progress_lesson_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_lesson_progress
    ADD CONSTRAINT student_lesson_progress_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES learning.lessons(lesson_id);


--
-- TOC entry 7627 (class 2606 OID 17892)
-- Name: student_notes student_notes_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_notes
    ADD CONSTRAINT student_notes_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7628 (class 2606 OID 17897)
-- Name: student_notes student_notes_lesson_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_notes
    ADD CONSTRAINT student_notes_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES learning.lessons(lesson_id);


--
-- TOC entry 7891 (class 2606 OID 21920)
-- Name: student_revision_sessions student_revision_sessions_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_revision_sessions
    ADD CONSTRAINT student_revision_sessions_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7892 (class 2606 OID 21925)
-- Name: student_revision_sessions student_revision_sessions_summary_version_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_revision_sessions
    ADD CONSTRAINT student_revision_sessions_summary_version_id_fkey FOREIGN KEY (summary_version_id) REFERENCES learning.revision_summary_versions(summary_version_id);


--
-- TOC entry 7893 (class 2606 OID 21930)
-- Name: student_revision_sessions student_revision_sessions_trigger_attempt_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_revision_sessions
    ADD CONSTRAINT student_revision_sessions_trigger_attempt_id_fkey FOREIGN KEY (trigger_attempt_id) REFERENCES assessment.assessment_attempts(attempt_id);


--
-- TOC entry 7617 (class 2606 OID 17732)
-- Name: student_topic_progress student_topic_progress_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_topic_progress
    ADD CONSTRAINT student_topic_progress_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7618 (class 2606 OID 17737)
-- Name: student_topic_progress student_topic_progress_topic_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.student_topic_progress
    ADD CONSTRAINT student_topic_progress_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES academic.topics(topic_id);


--
-- TOC entry 7623 (class 2606 OID 17838)
-- Name: study_sessions study_sessions_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.study_sessions
    ADD CONSTRAINT study_sessions_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7624 (class 2606 OID 17843)
-- Name: study_sessions study_sessions_lesson_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.study_sessions
    ADD CONSTRAINT study_sessions_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES learning.lessons(lesson_id);


--
-- TOC entry 7613 (class 2606 OID 17666)
-- Name: video_captions video_captions_caption_asset_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_captions
    ADD CONSTRAINT video_captions_caption_asset_id_fkey FOREIGN KEY (caption_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7614 (class 2606 OID 17661)
-- Name: video_captions video_captions_video_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_captions
    ADD CONSTRAINT video_captions_video_id_fkey FOREIGN KEY (video_id) REFERENCES learning.video_metadata(video_id);


--
-- TOC entry 7783 (class 2606 OID 19922)
-- Name: video_chapters video_chapters_video_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_chapters
    ADD CONSTRAINT video_chapters_video_id_fkey FOREIGN KEY (video_id) REFERENCES learning.video_metadata(video_id);


--
-- TOC entry 7790 (class 2606 OID 20018)
-- Name: video_feedback video_feedback_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_feedback
    ADD CONSTRAINT video_feedback_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7791 (class 2606 OID 20013)
-- Name: video_feedback video_feedback_video_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_feedback
    ADD CONSTRAINT video_feedback_video_id_fkey FOREIGN KEY (video_id) REFERENCES learning.video_metadata(video_id);


--
-- TOC entry 7786 (class 2606 OID 19969)
-- Name: video_interaction_responses video_interaction_responses_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_interaction_responses
    ADD CONSTRAINT video_interaction_responses_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7787 (class 2606 OID 19964)
-- Name: video_interaction_responses video_interaction_responses_interaction_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_interaction_responses
    ADD CONSTRAINT video_interaction_responses_interaction_id_fkey FOREIGN KEY (interaction_id) REFERENCES learning.video_interactions(interaction_id);


--
-- TOC entry 7784 (class 2606 OID 19947)
-- Name: video_interactions video_interactions_question_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_interactions
    ADD CONSTRAINT video_interactions_question_id_fkey FOREIGN KEY (question_id) REFERENCES assessment.questions(question_id);


--
-- TOC entry 7785 (class 2606 OID 19942)
-- Name: video_interactions video_interactions_video_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_interactions
    ADD CONSTRAINT video_interactions_video_id_fkey FOREIGN KEY (video_id) REFERENCES learning.video_metadata(video_id);


--
-- TOC entry 7611 (class 2606 OID 17626)
-- Name: video_metadata video_metadata_asset_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_metadata
    ADD CONSTRAINT video_metadata_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7612 (class 2606 OID 17631)
-- Name: video_metadata video_metadata_thumbnail_asset_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_metadata
    ADD CONSTRAINT video_metadata_thumbnail_asset_id_fkey FOREIGN KEY (thumbnail_asset_id) REFERENCES learning.content_assets(asset_id);


--
-- TOC entry 7788 (class 2606 OID 19993)
-- Name: video_playback_events video_playback_events_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_playback_events
    ADD CONSTRAINT video_playback_events_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7789 (class 2606 OID 19988)
-- Name: video_playback_events video_playback_events_video_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_playback_events
    ADD CONSTRAINT video_playback_events_video_id_fkey FOREIGN KEY (video_id) REFERENCES learning.video_metadata(video_id);


--
-- TOC entry 7920 (class 2606 OID 22378)
-- Name: video_watch_coverage video_watch_coverage_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_watch_coverage
    ADD CONSTRAINT video_watch_coverage_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7921 (class 2606 OID 22383)
-- Name: video_watch_coverage video_watch_coverage_video_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_watch_coverage
    ADD CONSTRAINT video_watch_coverage_video_id_fkey FOREIGN KEY (video_id) REFERENCES learning.video_metadata(video_id);


--
-- TOC entry 7621 (class 2606 OID 17803)
-- Name: video_watch_history video_watch_history_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_watch_history
    ADD CONSTRAINT video_watch_history_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7622 (class 2606 OID 17808)
-- Name: video_watch_history video_watch_history_video_id_fkey; Type: FK CONSTRAINT; Schema: learning; Owner: -
--

ALTER TABLE ONLY learning.video_watch_history
    ADD CONSTRAINT video_watch_history_video_id_fkey FOREIGN KEY (video_id) REFERENCES learning.video_metadata(video_id);


--
-- TOC entry 7673 (class 2606 OID 18580)
-- Name: chapter_prerequisites chapter_prerequisites_syllabus_version_id_chapter_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.chapter_prerequisites
    ADD CONSTRAINT chapter_prerequisites_syllabus_version_id_chapter_id_fkey FOREIGN KEY (syllabus_version_id, chapter_id) REFERENCES academic.chapters(syllabus_version_id, chapter_id);


--
-- TOC entry 7674 (class 2606 OID 18585)
-- Name: chapter_prerequisites chapter_prerequisites_syllabus_version_id_prerequisite_cha_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.chapter_prerequisites
    ADD CONSTRAINT chapter_prerequisites_syllabus_version_id_prerequisite_cha_fkey FOREIGN KEY (syllabus_version_id, prerequisite_chapter_id) REFERENCES academic.chapters(syllabus_version_id, chapter_id);


--
-- TOC entry 7687 (class 2606 OID 18770)
-- Name: chapter_unlock_history chapter_unlock_history_changed_by_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.chapter_unlock_history
    ADD CONSTRAINT chapter_unlock_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7688 (class 2606 OID 18755)
-- Name: chapter_unlock_history chapter_unlock_history_chapter_access_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.chapter_unlock_history
    ADD CONSTRAINT chapter_unlock_history_chapter_access_id_fkey FOREIGN KEY (chapter_access_id) REFERENCES progression.student_chapter_access(chapter_access_id);


--
-- TOC entry 7689 (class 2606 OID 18765)
-- Name: chapter_unlock_history chapter_unlock_history_override_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.chapter_unlock_history
    ADD CONSTRAINT chapter_unlock_history_override_id_fkey FOREIGN KEY (override_id) REFERENCES progression.faculty_overrides(override_id);


--
-- TOC entry 7690 (class 2606 OID 18760)
-- Name: chapter_unlock_history chapter_unlock_history_progression_evaluation_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.chapter_unlock_history
    ADD CONSTRAINT chapter_unlock_history_progression_evaluation_id_fkey FOREIGN KEY (progression_evaluation_id) REFERENCES progression.progression_evaluations(progression_evaluation_id);


--
-- TOC entry 7683 (class 2606 OID 18724)
-- Name: faculty_overrides faculty_overrides_approved_by_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.faculty_overrides
    ADD CONSTRAINT faculty_overrides_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7684 (class 2606 OID 18714)
-- Name: faculty_overrides faculty_overrides_chapter_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.faculty_overrides
    ADD CONSTRAINT faculty_overrides_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES academic.chapters(chapter_id);


--
-- TOC entry 7685 (class 2606 OID 18709)
-- Name: faculty_overrides faculty_overrides_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.faculty_overrides
    ADD CONSTRAINT faculty_overrides_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7686 (class 2606 OID 18719)
-- Name: faculty_overrides faculty_overrides_requested_by_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.faculty_overrides
    ADD CONSTRAINT faculty_overrides_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7678 (class 2606 OID 18668)
-- Name: progression_evaluations progression_evaluations_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.progression_evaluations
    ADD CONSTRAINT progression_evaluations_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7679 (class 2606 OID 18663)
-- Name: progression_evaluations progression_evaluations_result_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.progression_evaluations
    ADD CONSTRAINT progression_evaluations_result_id_fkey FOREIGN KEY (result_id) REFERENCES assessment.assessment_results(result_id);


--
-- TOC entry 7680 (class 2606 OID 18673)
-- Name: progression_evaluations progression_evaluations_syllabus_version_id_chapter_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.progression_evaluations
    ADD CONSTRAINT progression_evaluations_syllabus_version_id_chapter_id_fkey FOREIGN KEY (syllabus_version_id, chapter_id) REFERENCES academic.chapters(syllabus_version_id, chapter_id);


--
-- TOC entry 7681 (class 2606 OID 18678)
-- Name: progression_evaluations progression_evaluations_syllabus_version_id_next_chapter_i_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.progression_evaluations
    ADD CONSTRAINT progression_evaluations_syllabus_version_id_next_chapter_i_fkey FOREIGN KEY (syllabus_version_id, next_chapter_id) REFERENCES academic.chapters(syllabus_version_id, chapter_id);


--
-- TOC entry 7682 (class 2606 OID 18683)
-- Name: progression_evaluations progression_evaluations_syllabus_version_id_policy_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.progression_evaluations
    ADD CONSTRAINT progression_evaluations_syllabus_version_id_policy_id_fkey FOREIGN KEY (syllabus_version_id, policy_id) REFERENCES progression.progression_policies(syllabus_version_id, policy_id);


--
-- TOC entry 7671 (class 2606 OID 18557)
-- Name: progression_policies progression_policies_created_by_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.progression_policies
    ADD CONSTRAINT progression_policies_created_by_fkey FOREIGN KEY (created_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7672 (class 2606 OID 18552)
-- Name: progression_policies progression_policies_syllabus_version_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.progression_policies
    ADD CONSTRAINT progression_policies_syllabus_version_id_fkey FOREIGN KEY (syllabus_version_id) REFERENCES academic.syllabus_versions(syllabus_version_id);


--
-- TOC entry 7675 (class 2606 OID 18617)
-- Name: student_chapter_access student_chapter_access_chapter_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.student_chapter_access
    ADD CONSTRAINT student_chapter_access_chapter_id_fkey FOREIGN KEY (chapter_id) REFERENCES academic.chapters(chapter_id);


--
-- TOC entry 7676 (class 2606 OID 18612)
-- Name: student_chapter_access student_chapter_access_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.student_chapter_access
    ADD CONSTRAINT student_chapter_access_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7677 (class 2606 OID 18622)
-- Name: student_chapter_access student_chapter_access_unlocked_by_fkey; Type: FK CONSTRAINT; Schema: progression; Owner: -
--

ALTER TABLE ONLY progression.student_chapter_access
    ADD CONSTRAINT student_chapter_access_unlocked_by_fkey FOREIGN KEY (unlocked_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7565 (class 2606 OID 16893)
-- Name: campuses campuses_school_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.campuses
    ADD CONSTRAINT campuses_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7722 (class 2606 OID 19211)
-- Name: classrooms classrooms_campus_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.classrooms
    ADD CONSTRAINT classrooms_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES school.campuses(campus_id);


--
-- TOC entry 7723 (class 2606 OID 19206)
-- Name: classrooms classrooms_school_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.classrooms
    ADD CONSTRAINT classrooms_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7567 (class 2606 OID 18791)
-- Name: student_enrolments fk_enrolment_section; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.student_enrolments
    ADD CONSTRAINT fk_enrolment_section FOREIGN KEY (school_id, academic_year_id, section_id) REFERENCES academic.sections(school_id, academic_year_id, section_id);


--
-- TOC entry 7740 (class 2606 OID 19414)
-- Name: parent_feedback parent_feedback_parent_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_feedback
    ADD CONSTRAINT parent_feedback_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7741 (class 2606 OID 19419)
-- Name: parent_feedback parent_feedback_school_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_feedback
    ADD CONSTRAINT parent_feedback_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7737 (class 2606 OID 19394)
-- Name: parent_meetings parent_meetings_enrolment_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_meetings
    ADD CONSTRAINT parent_meetings_enrolment_id_fkey FOREIGN KEY (enrolment_id) REFERENCES school.student_enrolments(enrolment_id);


--
-- TOC entry 7738 (class 2606 OID 19384)
-- Name: parent_meetings parent_meetings_parent_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_meetings
    ADD CONSTRAINT parent_meetings_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7739 (class 2606 OID 19389)
-- Name: parent_meetings parent_meetings_teacher_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_meetings
    ADD CONSTRAINT parent_meetings_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7734 (class 2606 OID 19350)
-- Name: parent_student_links parent_student_links_parent_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_student_links
    ADD CONSTRAINT parent_student_links_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7735 (class 2606 OID 19355)
-- Name: parent_student_links parent_student_links_student_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_student_links
    ADD CONSTRAINT parent_student_links_student_id_fkey FOREIGN KEY (student_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7736 (class 2606 OID 19360)
-- Name: parent_student_links parent_student_links_verified_by_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.parent_student_links
    ADD CONSTRAINT parent_student_links_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES identity.users(user_id);


--
-- TOC entry 7727 (class 2606 OID 19261)
-- Name: periods periods_school_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.periods
    ADD CONSTRAINT periods_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7564 (class 2606 OID 16871)
-- Name: schools schools_tenant_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.schools
    ADD CONSTRAINT schools_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES identity.tenants(tenant_id);


--
-- TOC entry 7568 (class 2606 OID 16953)
-- Name: student_enrolments student_enrolments_academic_year_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.student_enrolments
    ADD CONSTRAINT student_enrolments_academic_year_id_fkey FOREIGN KEY (academic_year_id) REFERENCES academic.academic_years(academic_year_id);


--
-- TOC entry 7569 (class 2606 OID 16948)
-- Name: student_enrolments student_enrolments_campus_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.student_enrolments
    ADD CONSTRAINT student_enrolments_campus_id_fkey FOREIGN KEY (campus_id) REFERENCES school.campuses(campus_id);


--
-- TOC entry 7570 (class 2606 OID 16943)
-- Name: student_enrolments student_enrolments_school_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.student_enrolments
    ADD CONSTRAINT student_enrolments_school_id_fkey FOREIGN KEY (school_id) REFERENCES school.schools(school_id);


--
-- TOC entry 7571 (class 2606 OID 16938)
-- Name: student_enrolments student_enrolments_student_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.student_enrolments
    ADD CONSTRAINT student_enrolments_student_id_fkey FOREIGN KEY (student_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7724 (class 2606 OID 19240)
-- Name: teacher_assignments teacher_assignments_class_subject_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.teacher_assignments
    ADD CONSTRAINT teacher_assignments_class_subject_id_fkey FOREIGN KEY (class_subject_id) REFERENCES academic.class_subjects(class_subject_id);


--
-- TOC entry 7725 (class 2606 OID 19235)
-- Name: teacher_assignments teacher_assignments_section_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.teacher_assignments
    ADD CONSTRAINT teacher_assignments_section_id_fkey FOREIGN KEY (section_id) REFERENCES academic.sections(section_id);


--
-- TOC entry 7726 (class 2606 OID 19230)
-- Name: teacher_assignments teacher_assignments_teacher_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.teacher_assignments
    ADD CONSTRAINT teacher_assignments_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7732 (class 2606 OID 19322)
-- Name: timetable_exceptions timetable_exceptions_substitute_teacher_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.timetable_exceptions
    ADD CONSTRAINT timetable_exceptions_substitute_teacher_id_fkey FOREIGN KEY (substitute_teacher_id) REFERENCES identity.users(user_id);


--
-- TOC entry 7733 (class 2606 OID 19317)
-- Name: timetable_exceptions timetable_exceptions_timetable_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.timetable_exceptions
    ADD CONSTRAINT timetable_exceptions_timetable_id_fkey FOREIGN KEY (timetable_id) REFERENCES school.timetables(timetable_id);


--
-- TOC entry 7728 (class 2606 OID 19292)
-- Name: timetables timetables_classroom_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.timetables
    ADD CONSTRAINT timetables_classroom_id_fkey FOREIGN KEY (classroom_id) REFERENCES school.classrooms(classroom_id);


--
-- TOC entry 7729 (class 2606 OID 19297)
-- Name: timetables timetables_period_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.timetables
    ADD CONSTRAINT timetables_period_id_fkey FOREIGN KEY (period_id) REFERENCES school.periods(period_id);


--
-- TOC entry 7730 (class 2606 OID 19282)
-- Name: timetables timetables_section_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.timetables
    ADD CONSTRAINT timetables_section_id_fkey FOREIGN KEY (section_id) REFERENCES academic.sections(section_id);


--
-- TOC entry 7731 (class 2606 OID 19287)
-- Name: timetables timetables_teacher_assignment_id_fkey; Type: FK CONSTRAINT; Schema: school; Owner: -
--

ALTER TABLE ONLY school.timetables
    ADD CONSTRAINT timetables_teacher_assignment_id_fkey FOREIGN KEY (teacher_assignment_id) REFERENCES school.teacher_assignments(teacher_assignment_id);


-- Completed on 2027-01-01 19:55:27

--
-- PostgreSQL database dump complete
--

\unrestrict uvnIJyw0MSwIxVWL8fY9mxsLfyDjecCUqtdEqx1jDuUIbVrXc2v7ylKgqqq866W

