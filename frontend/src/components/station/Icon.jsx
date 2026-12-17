const PATHS = {
  eye: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  home: 'm3 11 9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5',
  play: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM10 8.5v7l5.5-3.5Z',
  alert: 'M12 3 2 20.5h20ZM12 9.5v5M12 17.4v.2',
  nodes: 'M4 4h16v6H4ZM4 14h16v6H4ZM7.5 7h.1M7.5 17h.1M11 7h6M11 17h6',
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15M15 6v15',
  pulse: 'M2 12h5l2.5-7 5 14 2.5-7h5',
  logout: 'M10 4H4v16h6M9 12h12M17 8l4 4-4 4',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.3 15.3 21 21',
  bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15ZM10 21h4',
  camera: 'M3 6h13v12H3ZM16 10l5-3v10l-5-3',
  fence: 'M5 21V7l2-3 2 3v14M15 21V7l2-3 2 3v14M2 11h20M2 17h20',
  back: 'M21 12H3M10 5l-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  down: 'm5 9 7 7 7-7',
  open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  antenna: 'M12 11v10M8 21l4-10 4 10M9.5 17h5M8.5 11.5a5 5 0 0 1 0-7M15.5 4.500a5 5 0 0 1 0 7M5.500 14a9 9 0 0 1 0-12M18.500 2a9 9 0 0 1 0 12M12 8v.1',
  link: 'M10 14a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1.500 1.500M14 10a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l1.500-1.500',
  gauge: 'M4 18a9.500 9.500 0 1 1 16 0M12 14l4-5M12 14v.1',
  database: 'M4 6c0-4 16-4 16 0s-16 4-16 0ZM4 6v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3.500 2',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  moon: 'M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500Z',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21c0-8 16-8 16 0',
  menu: 'M4 6h16M4 12h16M4 18h16',
  station: 'M3 21h18M6 21V9h12v12M10 21v-5h4v5M12 9V4M9 5.500a4.500 4.500 0 0 1 6 0',
  forest: 'm8 3 5 8H3ZM8 9l6 9H2ZM8 18v3M17 8l4 7h-5M15 18h7l-3-4M18 18v3',
  wrench: 'M14.500 6.500a4.500 4.500 0 0 1 6-3L17.500 6.500l2.500 2.500 1.500-1a4.500 4.500 0 0 1-5 4L9 20.500a2.100 2.100 0 0 1-3-3l8.500-8.500Z',
  users: 'M9 5a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7ZM2.500 20c0-6.500 13-6.500 13 0M16 5.500a3.200 3.200 0 0 1 0 6M18 15c2.200.700 3.500 2.300 3.500 5',
  stop: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9 9h6v6H9Z',
  bolt: 'M13 2 5 13.500h6L10 22l9-12h-6.500Z',
  battery: 'M3 8h15v9H3ZM21 11v3M6 11v3M9 11v3',
  computer: 'M3 5h18v11H3ZM9 20h6M12 16v4',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  close: 'm6 6 12 12M18 6 6 18',
  empty: 'M4 13 7 5h10l3 8v6H4ZM4 13h5l1 2h4l1-2h5',
};

export default function Icon({ name, size = 22 }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false };
  if (name === 'paw') return <svg {...common} fill="currentColor"><ellipse cx="4.800" cy="11" rx="2" ry="2.700"/><ellipse cx="9" cy="6" rx="2.100" ry="3"/><ellipse cx="15" cy="6" rx="2.100" ry="3"/><ellipse cx="19.200" cy="11" rx="2" ry="2.700"/><path d="M12 11c-3 0-6 4.500-6 7 0 3 3.500 2.500 6 2.500s6 .5 6-2.500c0-2.500-3-7-6-7Z"/></svg>;
  return <svg {...common} fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]}/></svg>;
}
