export const clock = (seconds: number) => {
  const whole = Math.floor(seconds)
  const minutes = Math.floor(whole / 60)
  const pad = (value: number) => String(value).padStart(2, '0')
  const prefix =
    minutes >= 60 ? Math.floor(minutes / 60) + ':' + pad(minutes % 60) : String(minutes)
  return prefix + ':' + pad(whole % 60)
}
