import type { ReactNode } from 'react'
function LandscapeIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="48"
      height="48"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}
export function SymbolOf({ index }: { index: number }) {
  if (index === 0)
    return (
      <LandscapeIcon>
        <path d="M4 8Q24 14 44 8L41 13Q24 18 7 13Z" fill="currentColor" strokeWidth="1" />
        <path
          d="M12 15L9 40H13L16 15M32 15L35 40H39L36 15M8 21H40V24H8ZM22 15V21H26V15"
          fill="currentColor"
          strokeWidth="1.7"
        />
        <path d="M5 41H17M31 41H43" />
      </LandscapeIcon>
    )
  if (index === 1)
    return (
      <LandscapeIcon>
        <path d="M24 3V12M21 7H27M20 10H28M24 12Q16 19 6 18L13 22H35L42 18Q32 19 24 12ZM15 23V27H33V23M11 33V41M37 33V41M5 41H43M21 41V35H27V41" />
        <path d="M15 26Q11 30 4 30L10 33H38L44 30Q37 30 33 26Z" fill="currentColor" />
      </LandscapeIcon>
    )
  if (index === 2)
    return (
      <LandscapeIcon>
        <circle cx="35" cy="11" r="5" fill="currentColor" stroke="none" />
        <path d="M3 37Q12 32 21 12H27Q36 32 45 37ZM15 24L20 22L23 25L26 21L31 24M5 41H30M34 41H41" />
      </LandscapeIcon>
    )
  if (index === 3)
    return (
      <LandscapeIcon>
        <circle cx="15" cy="13" r="7" />
        <path d="M4 27Q10 31 20 22T42 21Q30 19 30 29Q30 35 44 30M4 34Q10 38 21 30M17 40Q23 36 31 38T44 37" />
      </LandscapeIcon>
    )
  return (
    <LandscapeIcon>
      <path d="M24 3V12M22 10L19 25Q15 37 9 41H16Q24 28 32 41H39Q33 37 29 25L26 10ZM16 23H32V26H16ZM20 16H28M18 32H30M19 25L28 32M29 25L20 32M4 41H44" />
    </LandscapeIcon>
  )
}
export function SunLogo() {
  return (
    <svg width="49" height="48" viewBox="0 0 64 60" aria-hidden="true">
      <path fill="#df5236" d="M8 37a25 25 0 1 1 48-1L34 16 23 33l-5-3Z" />
      <path fill="#fbfaf4" d="m2 41 16-11 5 2 10-17 25 21 1 12H2Z" />
      <path fill="#203f48" d="M2 42Q14 39 31 19L35 19Q49 36 62 40Q42 37 31 41Q18 46 2 42Z" />
      <path fill="#fff9ed" d="M23 31 32 19H35L44 30 37 27 35 33 32 28 28 31 28 28Z" />
      <path fill="#1c5962" d="M4 45Q18 49 31 44T62 43Q55 44 47 48T24 53Q14 52 4 45Z" />
      <path fill="#1c5962" d="M20 55Q32 57 49 50Q36 62 20 55Z" />
    </svg>
  )
}
export function Stamp({ index }: { index: number }) {
  return (
    <span className="stamp">
      <SymbolOf index={index} />
      <span>御朱印</span>
    </span>
  )
}
