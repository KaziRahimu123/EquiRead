interface EquiReadLogoProps {
  size?: number;
  className?: string;
}

export function EquiReadLogo({ size = 24, className = "" }: EquiReadLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Document body with folded top-right corner */}
      <path
        d="M36 14H72L98 40V84C98 96.1503 88.1503 106 76 106H44C31.8497 106 22 96.1503 22 84V28C22 20.268 28.268 14 36 14Z"
        fill="#FFFFFF"
        stroke="#002D9C"
        strokeWidth="8"
        strokeLinejoin="round"
      />

      {/* Folded corner flap (IBM Blue) */}
      <path
        d="M72 14V30C72 35.5228 76.4772 40 82 40H98L72 14Z"
        fill="#0F62FE"
      />

      {/* Three text lines inside the document */}
      <rect x="35" y="34" width="28" height="7" rx="3.5" fill="#0F62FE" />
      <rect x="35" y="47" width="50" height="7" rx="3.5" fill="#0F62FE" />
      <rect x="35" y="60" width="50" height="7" rx="3.5" fill="#0F62FE" />

      {/* Eye arch & lower contour */}
      <path
        d="M23 84C32 71 45 66 60 66C75 66 88 71 97 84C88 99 75 106 60 106C45 106 32 99 23 84Z"
        fill="#FFFFFF"
        stroke="#002D9C"
        strokeWidth="8"
        strokeLinejoin="round"
      />

      {/* Blue iris */}
      <circle cx="60" cy="86" r="14" fill="#0F62FE" />

      {/* Dark navy pupil */}
      <circle cx="60" cy="86" r="6.5" fill="#002D9C" />

      {/* White light reflection */}
      <circle cx="65" cy="81" r="3" fill="#FFFFFF" />
    </svg>
  );
}