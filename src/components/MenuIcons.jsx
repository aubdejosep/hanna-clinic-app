// Custom line icons for the main navigation menu (24x24, Lucide-compatible stroke weight and sizing).
// Designed specifically for a veterinary clinic app — pet-themed where fitting and visually distinct from legacy systems.

const BASE = {
  viewBox: '0 0 24 24',
  width: 24,
  height: 24,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

// Board/Overview: 3-column station board
export function BoardOverviewIcon(props) {
  return (
    <svg {...BASE} {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M9 4v16" />
      <path d="M15 4v16" />
      <path d="M5.5 8.5h1" />
      <path d="M11.5 11.5h1" />
      <path d="M17.5 9.5h1" />
    </svg>
  )
}

// Clinic: clinic house with a veterinary cross
export function ClinicHouseIcon(props) {
  return (
    <svg {...BASE} {...props}>
      <path d="M3 10.5 12 3.5l9 7" />
      <path d="M5.5 9v10.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9" />
      <path d="M12 10.5v5" />
      <path d="M9.5 13h5" />
    </svg>
  )
}

// Appointments: clock with quick-check hand
export function AppointmentsClockIcon(props) {
  return (
    <svg {...BASE} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.2 2" />
      <path d="M16.5 3.5 19 6" />
      <path d="M7.5 3.5 5 6" />
    </svg>
  )
}

// Clients: pet owner (human) + dog side-by-side
export function ClientsOwnerDogIcon(props) {
  return (
    <svg {...BASE} {...props}>
      {/* Human */}
      <circle cx="7.5" cy="7" r="2.6" />
      <path d="M3 19.5v-1.2a4.3 4.3 0 0 1 4.5-4.3c1.5 0 2.8.6 3.6 1.6" />
      {/* Sitting dog beside owner */}
      <path d="M14.5 11.2c0-1.4 1.1-2.4 2.5-2.4s2.5 1 2.5 2.4v.6c.9.5 1.5 1.4 1.5 2.5v5.2h-7.5v-4.2c0-1.1.4-2 1-2.7v-1.4Z" />
      <path d="M15 9.2 13.8 7.5" />
      <path d="M19 9.2 20.2 7.5" />
      <circle cx="16.2" cy="11.4" r=".4" fill="currentColor" stroke="none" />
      <circle cx="18.2" cy="11.4" r=".4" fill="currentColor" stroke="none" />
    </svg>
  )
}

// Medical Records: cat wearing a nurse cap with cross
export function MedicalCatNurseIcon(props) {
  return (
    <svg {...BASE} {...props}>
      {/* Nurse cap with tiny cross */}
      <path d="M7.5 7.5 8.5 3.8h7l1 3.7" />
      <path d="M12 4.8v2" />
      <path d="M11 5.8h2" />
      {/* Cat ears & face */}
      <path d="M5.5 10.5 6.8 7.5l2.4 1.4h5.6l2.4-1.4 1.3 3" />
      <path d="M5.5 10.5c-.6 1.2-.8 2.4-.5 3.9.6 3.2 3.5 5.6 7 5.6s6.4-2.4 7-5.6c.3-1.5.1-2.7-.5-3.9" />
      {/* Eyes & whiskers */}
      <circle cx="9.6" cy="13.2" r=".5" fill="currentColor" stroke="none" />
      <circle cx="14.4" cy="13.2" r=".5" fill="currentColor" stroke="none" />
      <path d="M11.3 15.2h1.4l-.7.8Z" />
      <path d="M3.5 13.5h2.2M3.5 15.5h2.2M18.3 13.5h2.2M18.3 15.5h2.2" />
    </svg>
  )
}

// Prescriptions: dog face paired with Rx symbol
export function PrescriptionDogRxIcon(props) {
  return (
    <svg {...BASE} {...props}>
      {/* Dog head (left/top) */}
      <path d="M4.5 9.2C3.3 9.7 2.8 11 3 12.6c.2 1.2 1.1 1.6 1.8 1.2" />
      <path d="M12.5 9.2c1.2.5 1.7 1.8 1.5 3.4-.2 1.2-1.1 1.6-1.8 1.2" />
      <path d="M4.8 9.2c.6-2.4 2-3.7 3.7-3.7s3.1 1.3 3.7 3.7v4.3c0 2-1.6 3.5-3.7 3.5s-3.7-1.5-3.7-3.5V9.2Z" />
      <circle cx="7.2" cy="10.8" r=".45" fill="currentColor" stroke="none" />
      <circle cx="9.8" cy="10.8" r=".45" fill="currentColor" stroke="none" />
      <path d="M7.9 13h1.2" />
      {/* Rx symbol (bottom-right) */}
      <path d="M15.2 18.8V13h2.1a1.6 1.6 0 0 1 0 3.2h-2.1" />
      <path d="M16.8 16.2 21 20.5" />
      <path d="M21 16.8 17.5 20.5" />
    </svg>
  )
}

// Inventory: stacked shelves / supply layers
export function InventoryLayersIcon(props) {
  return (
    <svg {...BASE} {...props}>
      <path d="m12 3.5 8.5 4.3L12 12 3.5 7.8 12 3.5Z" />
      <path d="m3.5 12.2 8.5 4.2 8.5-4.2" />
      <path d="m3.5 16.4 8.5 4.1 8.5-4.1" />
    </svg>
  )
}

// Finances: stacked coins
export function FinancesCoinsIcon(props) {
  return (
    <svg {...BASE} {...props}>
      <ellipse cx="9.5" cy="7.5" rx="5.5" ry="2.5" />
      <path d="M4 7.5v4c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5v-4" />
      <path d="M4 11.5v4c0 1.4 2.5 2.5 5.5 2.5.7 0 1.4-.1 2-.2" />
      <circle cx="16.5" cy="16.5" r="4" />
      <path d="M16.5 14.8v3.4" />
    </svg>
  )
}

// User Guide: compass
export function GuideCompassIcon(props) {
  return (
    <svg {...BASE} {...props}>
      <circle cx="12" cy="12" r="9" />
      <polygon points="15.8 8.2 13.8 13.8 8.2 15.8 10.2 10.2 15.8 8.2" />
    </svg>
  )
}

// Certificates: official document with ribbon seal
export function CertificatesBadgeIcon(props) {
  return (
    <svg {...BASE} {...props}>
      <path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-3.5" />
      <path d="M9.5 16.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5" />
      <path d="M7.5 8.5h9M7.5 11.5h5" />
      <circle cx="12.5" cy="15.5" r="2.7" />
      <path d="m11 17.8-.6 3.2 2.1-1.2 2.1 1.2-.6-3.2" />
    </svg>
  )
}
