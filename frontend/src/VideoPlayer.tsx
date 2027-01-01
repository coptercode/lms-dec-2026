import { useEffect, useState } from 'react'
import { api } from './services/api'

export default function VideoPlayer({
  versionId
}: {
  versionId: string
}) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    let objectUrl = ''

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
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [versionId])

  if (error) return <div className="error">{error}</div>
  if (!url) return <p>Loading video...</p>

  return (
    <video
      src={url}
      controls
      controlsList="nodownload"
      style={{
        width: '100%',
        maxHeight: 500,
        background: '#000',
        borderRadius: 12
      }}
    />
  )
}
