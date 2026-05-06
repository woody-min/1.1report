"use client"

import { useState, useCallback } from "react"
import * as XLSX from "xlsx"
import Papa from "papaparse"
import {
  Upload,
  FileSearch,
  Download,
  ArrowRight,
  RefreshCw,
  AlertCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { FileDropzone } from "@/components/file-dropzone"
import { Stepper } from "@/components/stepper"
import { DataTable } from "@/components/data-table"
import { ThemeToggle } from "@/components/theme-toggle"

interface ProcessedRow {
  [key: string]: unknown
}

const STEPS = [
  { id: 1, title: "파일 업로드", description: "두 파일을 업로드하세요" },
  { id: 2, title: "데이터 분석", description: "매칭 결과를 확인하세요" },
  { id: 3, title: "다운로드", description: "결과를 내보내세요" },
]

export function AdDataProcessor() {
  const [currentStep, setCurrentStep] = useState(1)
  const [naverFile, setNaverFile] = useState<File | null>(null)
  const [internalFile, setInternalFile] = useState<File | null>(null)
  const [processedData, setProcessedData] = useState<ProcessedRow[]>([])
  const [isProcessing, setIsProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [matchStats, setMatchStats] = useState<{
    total: number
    matched: number
  } | null>(null)

  const parseNaverFile = async (file: File): Promise<ProcessedRow[]> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = (e) => {
        try {
          const buffer = e.target?.result as ArrayBuffer
          
          let parsedData: any[] | null = null;
          let headerRowIndex = -1;
          
          const requiredKeywords = [
            ["캠페인", "campaign"],
            ["그룹", "group", "광고그룹"],
            ["소재", "material", "광고소재", "키워드"]
          ];

          let debugSnippet = "";
          
          // 엑셀 파일 여부 확인 (.xlsx 확장자 또는 PK 시그니처)
          const isExcel = file.name.toLowerCase().match(/\.xlsx?$/) || new Uint8Array(buffer)[0] === 0x50; // 'P'

          if (isExcel) {
            const workbook = XLSX.read(buffer, { type: "array" });
            const worksheet = workbook.Sheets[workbook.SheetNames[0]];
            const rawData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" }) as any[][];
            
            for (let i = 0; i < Math.min(rawData.length, 20); i++) {
              const row = rawData[i];
              if (!Array.isArray(row)) continue;
              const hasAll = requiredKeywords.every(keywords => 
                row.some(cell => {
                   const str = String(cell || "").toLowerCase().replace(/\s+/g, '');
                   return keywords.some(kw => str.includes(kw.toLowerCase()));
                })
              );
              if (hasAll) {
                headerRowIndex = i;
                parsedData = rawData;
                break;
              }
            }
          } else {
            // CSV인 경우: EUC-KR 시도 후 실패하면 UTF-8 시도
            const encodings = ['euc-kr', 'utf-8'];

            for (const encoding of encodings) {
              const text = new TextDecoder(encoding).decode(buffer);
              if (encoding === 'utf-8') {
                debugSnippet = text.substring(0, 100).replace(/\n/g, " ");
              }
              
              const results = Papa.parse<any[]>(text, {
                header: false,
                skipEmptyLines: true,
              });
              const data = results.data;
              
              for (let i = 0; i < Math.min(data.length, 20); i++) {
                const row = data[i];
                if (!Array.isArray(row)) continue;
                
                const hasAll = requiredKeywords.every(keywords => 
                  row.some(cell => {
                     const str = String(cell || "").toLowerCase().replace(/\s+/g, '');
                     return keywords.some(kw => str.includes(kw.toLowerCase()));
                  })
                );
                
                if (hasAll) {
                  headerRowIndex = i;
                  parsedData = data;
                  break;
                }
              }
              if (headerRowIndex !== -1) break;
            }
          }

          if (headerRowIndex === -1 || !parsedData) {
            if (isExcel) {
               return reject(new Error(`업로드하신 엑셀 파일에서 필수 컬럼(캠페인, 그룹, 소재)을 찾을 수 없습니다.`));
            } else {
               return reject(new Error(`필수 컬럼(캠페인, 그룹, 소재)을 찾을 수 없습니다. (미리보기: ${debugSnippet})`));
            }
          }

          const headers = parsedData[headerRowIndex].map(h => String(h || "").trim());
          const processedData: ProcessedRow[] = [];
          for (let i = headerRowIndex + 1; i < parsedData.length; i++) {
            const row = parsedData[i];
            if (!Array.isArray(row) || row.length === 0) continue;
            
            const obj: ProcessedRow = {};
            headers.forEach((header, index) => {
              obj[header] = row[index];
            });
            processedData.push(obj);
          }
          
          resolve(processedData);
        } catch (err) {
          reject(new Error("네이버 파일 처리 오류: " + (err instanceof Error ? err.message : "")));
        }
      }
      reader.onerror = () => reject(new Error("네이버 파일을 읽을 수 없습니다"));
      reader.readAsArrayBuffer(file);
    })
  }

  const parseInternalFile = async (file: File): Promise<ProcessedRow[]> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = (e) => {
        try {
          const data = e.target?.result
          const workbook = XLSX.read(data, { type: "binary" })
          const sheetName = workbook.SheetNames[0]
          const worksheet = workbook.Sheets[sheetName]
          const rawData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" }) as any[][]
          
          const requiredKeywords = [
            ["캠페인", "campaign"],
            ["그룹", "group", "광고그룹"],
            ["상품", "product", "소재", "원본"]
          ];
          
          let headerRowIndex = -1;
          for (let i = 0; i < Math.min(rawData.length, 20); i++) {
            const row = rawData[i];
            if (!Array.isArray(row)) continue;
            
            const hasAll = requiredKeywords.every(keywords => 
              row.some(cell => {
                 const str = String(cell || "").toLowerCase();
                 return keywords.some(kw => str.includes(kw.toLowerCase()));
              })
            );
            
            if (hasAll) {
              headerRowIndex = i;
              break;
            }
          }

          if (headerRowIndex === -1) {
            headerRowIndex = 0; 
          }

          const headers = rawData[headerRowIndex].map(h => String(h || "").trim());
          const processedData: ProcessedRow[] = [];
          for (let i = headerRowIndex + 1; i < rawData.length; i++) {
            const row = rawData[i];
            if (!Array.isArray(row) || row.length === 0) continue;
            
            const obj: ProcessedRow = {};
            headers.forEach((header, index) => {
              obj[header] = row[index] !== undefined ? row[index] : "";
            });
            processedData.push(obj);
          }
          resolve(processedData)
        } catch (err) {
          reject(new Error("내부 데이터 파일 처리 중 오류가 발생했습니다."));
        }
      }
      reader.onerror = () => reject(new Error("내부 데이터 파일을 읽을 수 없습니다"));
      reader.readAsBinaryString(file);
    })
  }

  const findColumn = (
    row: ProcessedRow,
    keywords: string[]
  ): string | undefined => {
    if (!row) return undefined;
    const keys = Object.keys(row)
    return keys.find((key) =>
      keywords.some((keyword) => key.toLowerCase().includes(keyword.toLowerCase()))
    )
  }

  const processData = useCallback(async () => {
    if (!naverFile || !internalFile) return

    setIsProcessing(true)
    setError(null)

    try {
      let naverData = await parseNaverFile(naverFile)
      const internalData = await parseInternalFile(internalFile)

      if (naverData.length === 0 || internalData.length === 0) {
        throw new Error("파일에 데이터가 없습니다")
      }

      // Find column names dynamically
      const naverCampaignCol = findColumn(naverData[0], ["캠페인", "campaign"])
      const naverGroupCol = findColumn(naverData[0], ["그룹", "group", "광고그룹"])
      const naverMaterialCol = findColumn(naverData[0], ["소재", "material", "광고소재"])
      const naverImpressionCol = findColumn(naverData[0], ["노출", "impression", "노출수"])

      const internalCampaignCol = findColumn(internalData[0], ["캠페인", "campaign"])
      const internalGroupCol = findColumn(internalData[0], ["그룹", "group", "광고그룹"])
      const internalProductCol = findColumn(internalData[0], [
        "상품",
        "product",
        "소재",
        "원본",
      ])
      const internalImpressionCol = findColumn(internalData[0], [
        "노출",
        "impression",
        "노출수",
      ])

      if (!naverCampaignCol || !naverGroupCol || !naverMaterialCol) {
        throw new Error(
          "네이버 광고 파일에서 필수 컬럼(캠페인명, 그룹명, 소재명)을 찾을 수 없습니다"
        )
      }

      if (!internalCampaignCol || !internalGroupCol || !internalProductCol) {
        throw new Error(
          "내부 데이터 파일에서 필수 컬럼(캠페인명, 그룹명, 상품명)을 찾을 수 없습니다"
        )
      }

      // 네이버 데이터(A) 전처리: 캠페인 또는 노출수가 빈 행 제거
      naverData = naverData.filter((row) => {
        const camp = row[naverCampaignCol];
        const imp = naverImpressionCol ? row[naverImpressionCol] : undefined;
        
        const isCampEmpty = camp === null || camp === undefined || String(camp).trim() === '';
        const isImpEmpty = imp === null || imp === undefined || String(imp).trim() === '';
        
        return !isCampEmpty && !isImpEmpty;
      })

      // Group internal data by campaign + group
      const internalMap = new Map<string, ProcessedRow[]>()
      internalData.forEach((row) => {
        const c = String(row[internalCampaignCol] || "").trim()
        const g = String(row[internalGroupCol] || "").trim()
        const key = `${c}|||${g}`
        if (!internalMap.has(key)) {
          internalMap.set(key, [])
        }
        internalMap.get(key)!.push(row)
      })

      // Sort each group by impressions (descending)
      internalMap.forEach((rows) => {
        if (internalImpressionCol) {
          rows.sort(
            (a, b) => {
              const valA = Number(String(a[internalImpressionCol] || "").replace(/[^0-9.-]+/g,"")) || 0;
              const valB = Number(String(b[internalImpressionCol] || "").replace(/[^0-9.-]+/g,"")) || 0;
              return valB - valA;
            }
          )
        }
      })

      // Group naver data by campaign + group and sort by impressions
      const naverGroups = new Map<string, ProcessedRow[]>()
      naverData.forEach((row) => {
        const c = String(row[naverCampaignCol] || "").trim()
        const g = String(row[naverGroupCol] || "").trim()
        const key = `${c}|||${g}`
        if (!naverGroups.has(key)) {
          naverGroups.set(key, [])
        }
        naverGroups.get(key)!.push(row)
      })

      naverGroups.forEach((rows) => {
        if (naverImpressionCol) {
          rows.sort(
            (a, b) => {
              const valA = Number(String(a[naverImpressionCol] || "").replace(/[^0-9.-]+/g,"")) || 0;
              const valB = Number(String(b[naverImpressionCol] || "").replace(/[^0-9.-]+/g,"")) || 0;
              return valB - valA;
            }
          )
        }
      })

      // Match and replace material names
      let matchedCount = 0
      const result: ProcessedRow[] = []

      naverGroups.forEach((naverRows, key) => {
        const internalRows = internalMap.get(key) || []

        naverRows.forEach((naverRow, index) => {
          const newRow = { ...naverRow }

          if (index < internalRows.length) {
            const internalRow = internalRows[index]
            newRow[naverMaterialCol] = internalRow[internalProductCol]
            matchedCount++
          }

          result.push(newRow)
        })
      })

      setProcessedData(result)
      setMatchStats({ total: naverData.length, matched: matchedCount })
      setCurrentStep(2)
    } catch (err) {
      setError(err instanceof Error ? err.message : "처리 중 오류가 발생했습니다")
    } finally {
      setIsProcessing(false)
    }
  }, [naverFile, internalFile])

  const downloadResult = useCallback(() => {
    if (processedData.length === 0) return

    const worksheet = XLSX.utils.json_to_sheet(processedData)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, "결과")

    const fileName = `광고_소재명_치환_결과_${new Date().toISOString().slice(0, 10)}.xlsx`
    XLSX.writeFile(workbook, fileName)

    setCurrentStep(3)
  }, [processedData])

  const reset = useCallback(() => {
    setCurrentStep(1)
    setNaverFile(null)
    setInternalFile(null)
    setProcessedData([])
    setError(null)
    setMatchStats(null)
  }, [])

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card">
        <div className="container mx-auto flex items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary">
              <FileSearch className="h-5 w-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-foreground">
                광고 소재명 매핑 도구
              </h1>
              <p className="text-sm text-muted-foreground">
                네이버 광고 리포트 자동 치환
              </p>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-8">
        {/* Stepper */}
        <div className="mb-10">
          <Stepper steps={STEPS} currentStep={currentStep} />
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mb-6 flex items-center gap-3 rounded-lg border border-destructive/50 bg-destructive/10 p-4">
            <AlertCircle className="h-5 w-5 text-destructive" />
            <p className="text-sm text-destructive">{error}</p>
          </div>
        )}

        {/* Step 1: File Upload */}
        {currentStep === 1 && (
          <div className="mx-auto max-w-3xl space-y-6">
            <div className="rounded-xl border border-border bg-card p-6">
              <h2 className="mb-6 text-xl font-semibold text-foreground">
                파일 업로드
              </h2>
              <div className="grid gap-6 md:grid-cols-2">
                <FileDropzone
                  label="[A] 네이버 광고 리포트"
                  description="캠페인명, 그룹명, 소재명, 노출수 포함"
                  file={naverFile}
                  onFileSelect={setNaverFile}
                />
                <FileDropzone
                  label="[B] 회사 내부 데이터"
                  description="캠페인명, 그룹명, 원본 상품명, 노출수 포함"
                  file={internalFile}
                  onFileSelect={setInternalFile}
                />
              </div>

              <div className="mt-6 flex justify-center">
                <Button
                  onClick={processData}
                  disabled={!naverFile || !internalFile || isProcessing}
                  size="lg"
                  className="gap-2"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      처리 중...
                    </>
                  ) : (
                    <>
                      데이터 분석하기
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Instructions */}
            <div className="rounded-xl border border-border bg-muted/30 p-6">
              <h3 className="mb-4 font-semibold text-foreground">사용 방법</h3>
              <ol className="space-y-2 text-sm text-muted-foreground">
                <li className="flex gap-2">
                  <span className="font-semibold text-primary">1.</span>
                  네이버 광고 리포트 파일을 왼쪽에 업로드합니다.
                </li>
                <li className="flex gap-2">
                  <span className="font-semibold text-primary">2.</span>
                  회사 내부 데이터 파일을 오른쪽에 업로드합니다.
                </li>
                <li className="flex gap-2">
                  <span className="font-semibold text-primary">3.</span>
                  {`"데이터 분석하기" 버튼을 클릭하면 캠페인명과 그룹명이 일치하는 항목을
                  찾아 노출수 기준으로 소재명을 자동 매칭합니다.`}
                </li>
                <li className="flex gap-2">
                  <span className="font-semibold text-primary">4.</span>
                  결과를 확인하고 엑셀 파일로 다운로드합니다.
                </li>
              </ol>
            </div>
          </div>
        )}

        {/* Step 2: Preview Results */}
        {currentStep >= 2 && processedData.length > 0 && (
          <div className="space-y-6">
            {/* Stats */}
            {matchStats && (
              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-sm text-muted-foreground">전체 항목</p>
                  <p className="text-2xl font-bold text-foreground">
                    {matchStats.total.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-sm text-muted-foreground">매칭 완료</p>
                  <p className="text-2xl font-bold text-primary">
                    {matchStats.matched.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-sm text-muted-foreground">매칭률</p>
                  <p className="text-2xl font-bold text-foreground">
                    {((matchStats.matched / matchStats.total) * 100).toFixed(1)}%
                  </p>
                </div>
              </div>
            )}

            {/* Data Preview */}
            <div className="rounded-xl border border-border bg-card p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-semibold text-foreground">
                  결과 미리보기
                </h2>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={reset} className="gap-2">
                    <RefreshCw className="h-4 w-4" />
                    처음부터
                  </Button>
                  <Button onClick={downloadResult} className="gap-2">
                    <Download className="h-4 w-4" />
                    엑셀 다운로드
                  </Button>
                </div>
              </div>
              <DataTable
                data={processedData}
                highlightColumn={
                  Object.keys(processedData[0] || {}).find(
                    (k) =>
                      k.includes("소재") ||
                      k.toLowerCase().includes("material")
                  ) || undefined
                }
              />
            </div>
          </div>
        )}

        {/* Step 3: Download Complete */}
        {currentStep === 3 && (
          <div className="mx-auto max-w-md text-center">
            <div className="rounded-xl border border-border bg-card p-8">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                <Download className="h-8 w-8 text-primary" />
              </div>
              <h2 className="mb-2 text-xl font-semibold text-foreground">
                다운로드 완료!
              </h2>
              <p className="mb-6 text-muted-foreground">
                소재명이 치환된 엑셀 파일이 다운로드되었습니다.
              </p>
              <Button onClick={reset} variant="outline" className="gap-2">
                <RefreshCw className="h-4 w-4" />
                새 파일 처리하기
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
