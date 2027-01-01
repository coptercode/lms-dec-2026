import { useEffect, useRef, useState } from 'react'
import { api } from './services/api'

type WatchEvent = 'START' | 'HEARTBEAT' | 'SEEK' | 'PAUSE'

export default function VideoPlayer({
  versionId,
  enrolmentId
}: {
  versionId: string
  enrolmentId?: string
}) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [trackingError, setTrackingError] = useState('')
  const [status, setStatus] = useState('Ready')

  const videoRef = useRef<HTMLVideoElement>(null)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const seeking = useRef(false)
  const active = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    let objectUrl = ''

    active.current = true
    setUrl('')
    setError('')
    setTrackingError('')
    setStatus('Ready')

    api.get(`/video/${encodeURIComponent(versionId)}/playback`, {
      responseType: 'blob',
      signal: controller.signal,
      timeout: 120000
    }).then(response => {
      if (controller.signal.aborted) return
      objectUrl = URL.createObjectURL(response.data)
      setUrl(objectUrl)
    }).catch(() => {
      if (!controller.signal.aborted) {
        setError('Video unavailable or access restricted.')
      }
    })

    return () => {
      active.current = false
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [versionId])

  function record(event: WatchEvent) {
    const video = videoRef.current

    if (!video || !enrolmentId) return

    const positionSeconds = Math.max(
      0,
      event === "PAUSE" && video.ended ? Math.ceil(video.duration) : Math.floor(video.currentTime)
    )

    const payload = {
      enrolmentId,
      contentVersionId: versionId,
      positionSeconds,
      event
    }

    queue.current = queue.current.then(async () => {
      try {
        const response = await api.post('/video/watch', payload)

        const result = response.data.data

        if (active.current) {
          setTrackingError('')
          setStatus('Learning progress saved')
        }

        console.debug('Video progress:', result)
      } catch {
        if (active.current) {
          setTrackingError(
            'Progress could not be saved. Check your connection or sign in again.'
          )
        }
      }
    })
  }

  const recordRef = useRef(record)
  recordRef.current = record

  useEffect(() => {
    const timer = window.setInterval(() => {
      const video = videoRef.current

      if (
        video &&
        !video.paused &&
        !video.ended &&
        !video.seeking &&
        !seeking.current
      ) {
        recordRef.current('HEARTBEAT')
      }
    }, 5000)

    return () => window.clearInterval(timer)
  }, [versionId, enrolmentId])

  if (error) return <div className="error">{error}</div>
  if (!url) return <p>Loading video...</p>

  return (
    <section>
      <video
        ref={videoRef}
        src={url}
        controls
        controlsList="nodownload"
        onPlay={() => {
          setStatus('Tracking learning progress')
          record('START')
        }}
        onPause={() => {
          if (!seeking.current && !videoRef.current?.seeking && !videoRef.current?.ended) {
            record('PAUSE')
          }
        }}
        onSeeking={() => {
          seeking.current = true
        }}
        onSeeked={() => {
          seeking.current = false
          record('SEEK')
        }}
        onEnded={() => {
          record('PAUSE')
        }}
        style={{
          width: '100%',
          maxHeight: 500,
          background: '#000',
          borderRadius: 12
        }}
      />

      <div style={{
        padding: 14,
        marginTop: 10,
        borderRadius: 10,
        background: '#eef2ff',
        color: '#3730a3'
      }}>
        {enrolmentId
          ? status
          : 'Learning progress tracking unavailable'}
      </div>

      {trackingError && (
        <div className="error">{trackingError}</div>
      )}
    </section>
  )
}


