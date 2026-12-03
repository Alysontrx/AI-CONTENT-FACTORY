import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function GET() {
  const filePath = path.join(
    process.cwd(),
    "output",
    "infoproduto-marmita",
    "ebook-marmita-fit.html"
  );

  if (!fs.existsSync(filePath)) {
    return NextResponse.json(
      { error: "E-book ainda não gerado." },
      { status: 404 }
    );
  }

  const html = fs.readFileSync(filePath, "utf8");
  return new NextResponse(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
