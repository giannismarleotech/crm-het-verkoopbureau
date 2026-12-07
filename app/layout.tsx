import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {title:'HVB Call OS | Het Verkoopbureau',description:'Jouw klanten, gesprekken en opvolging. Eén werkplek.',robots:{index:false,follow:false},icons:{icon:'/favicon.svg'}};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){return <html lang="nl"><body>{children}</body></html>}
