export function Logo({ size = 30, name = true }: { size?: number; name?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <img src="/icon.svg" width={size} height={size} alt="" />
      {name ? <span className="text-[1.05rem] font-bold tracking-tight whitespace-nowrap">NEXUS CALC</span> : <span className="sr-only">NEXUS CALC</span>}
    </span>
  )
}
