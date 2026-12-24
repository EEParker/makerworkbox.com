import { useEffect, useRef, useState } from 'react'
import { image, type ImageJob } from '../api'

export function GeometryImage({ job, ...props }: Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> & { job: ImageJob }) {
  const ref = useRef<HTMLImageElement>(null)
  const [url, setUrl] = useState<string>()
  const key = JSON.stringify(job)
  useEffect(() => {
    const ctrl = new AbortController()
    let object: string | undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      image(job, ctrl.signal)
        .then((value) => {
          if (ctrl.signal.aborted) URL.revokeObjectURL(value)
          else {
            object = value
            setUrl(value)
          }
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setUrl(undefined)
        })
    })
    if (ref.current) observer.observe(ref.current)
    return () => {
      ctrl.abort()
      observer.disconnect()
      if (object) URL.revokeObjectURL(object)
    }
  }, [key])
  return <img ref={ref} {...props} src={url} />
}
