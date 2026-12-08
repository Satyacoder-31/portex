import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const format = searchParams.get('format') || searchParams.get('type');
  const assetName = format === 'aab' ? 'portex-play-console.aab' : 'portex.apk';
  const releaseUrl = `https://github.com/Satyacoder-31/portex/releases/download/v1.0.3/${assetName}`;
  return NextResponse.redirect(releaseUrl, 302);
}

