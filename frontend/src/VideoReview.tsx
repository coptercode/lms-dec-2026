import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { api } from "./services/api";
import "./StudentAssignments.css";

interface ReviewJob {
    video_job_id: string;
    video_title: string;
    narration_language: string;
    requested_by: string;
    created_at: string;
    completed_at: string | null;
}

function errorMessage(error: unknown) {
    if (isAxiosError(error)) {
        const data = error.response?.data;

        return data?.message ||
            data?.data?.status ||
            error.message;
    }

    return error instanceof Error
        ? error.message
        : "Operation failed";
}

export default function VideoReview() {

    const [jobs, setJobs] = useState<ReviewJob[]>([]);
    const [selected, setSelected] = useState<ReviewJob | null>(null);
    const [preview, setPreview] = useState("");
    const [comments, setComments] = useState("");
    const [approved, setApproved] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    async function loadJobs() {
        setBusy(true);
        setError("");

        try {
            const response = await api.get("/ai/reviews/pending");

            const rows = response.data.data ?? response.data;

            setJobs(Array.isArray(rows) ? rows : []);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    useEffect(() => {
        void loadJobs();
    }, []);

    useEffect(() => {
        return () => {
            if (preview) URL.revokeObjectURL(preview);
        };
    }, [preview]);

    async function openPreview(job: ReviewJob) {

        setSelected(job);
        setPreview("");
        setComments("");
        setApproved(false);
        setMessage("");
        setError("");
        setBusy(true);

        try {
            const response = await api.get(
                `/ai/reviews/${job.video_job_id}/preview`,
                {
                    responseType: "blob",
                    timeout: 120000
                }
            );

            setPreview(URL.createObjectURL(response.data));

        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function publish() {

        if (!selected || !preview || !approved) return;

        if (comments.trim().length < 10) {
            setError("Enter at least 10 characters of review comments.");
            return;
        }

        if (!window.confirm("Approve and publish this video for students?")) {
            return;
        }

        setBusy(true);
        setError("");
        setMessage("");

        try {

            await api.post(
                `/ai/reviews/${selected.video_job_id}/publish`,
                {
                    approved: true,
                    comments: comments.trim()
                }
            );

            setSelected(null);
            setPreview("");
            setComments("");
            setApproved(false);

            setMessage("Video approved and published successfully.");

            await loadJobs();

        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="vr-page">

            <header className="vr-header">
                <div>
                    <h2>Content Review Studio</h2>
                    <p>Review educational videos before publishing.</p>
                </div>

                <button disabled={busy} onClick={loadJobs}>
                    Refresh
                </button>
            </header>

            <div className="vr-stats">
                <strong>{jobs.length}</strong>
                <span>Videos awaiting review</span>
            </div>

            {error && <div className="vr-error">{error}</div>}

            {message && <div className="vr-success">{message}</div>}

            {busy && <p>Processing request...</p>}

            <div className="vr-grid">

                <div className="vr-panel">

                    <h3>Pending Reviews</h3>

                    {!busy && jobs.length === 0 && (
                        <p>No pending videos available.</p>
                    )}

                    {jobs.map(job => (
                        <article
                            className="vr-card"
                            key={job.video_job_id}
                        >
                            <h3>{job.video_title}</h3>

                            <p>
                                Language: {
                                    job.narration_language === "ta"
                                    ? "Tamil"
                                    : "English"
                                }
                            </p>

                            <span className="vr-badge">
                                UNDER REVIEW
                            </span>

                            <button
                                disabled={busy}
                                onClick={() => openPreview(job)}
                            >
                                Preview & Review
                            </button>

                        </article>
                    ))}

                </div>

                <div className="vr-panel">

                    <h3>Video Preview</h3>

                    {!selected && (
                        <p>Select a video to begin reviewing.</p>
                    )}

                    {selected && (
                        <>
                            <h3>{selected.video_title}</h3>

                            {preview && (
                                <video
                                    key={preview}
                                    src={preview}
                                    controls
                                    preload="metadata"
                                />
                            )}

                            <label htmlFor="review-comments">
                                Review Comments
                            </label>

                            <textarea
                                id="review-comments"
                                rows={5}
                                maxLength={2000}
                                value={comments}
                                onChange={e => setComments(e.target.value)}
                                placeholder="Review accuracy, narration and educational quality..."
                            />

                            <label className="vr-check">
                                <input
                                    type="checkbox"
                                    checked={approved}
                                    onChange={e => setApproved(e.target.checked)}
                                />

                                I have reviewed the video and approve it for students.
                            </label>

                            <button
                                className="vr-publish"
                                disabled={
                                    busy ||
                                    !preview ||
                                    !approved ||
                                    comments.trim().length < 10
                                }
                                onClick={publish}
                            >
                                Approve & Publish
                            </button>
                        </>
                    )}

                </div>

            </div>

        </section>
    );
}
