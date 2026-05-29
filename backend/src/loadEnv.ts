/**
 * Nạp biến môi trường từ .env — PHẢI import đầu tiên trong server.ts.
 *
 * override: true để giá trị trong .env LUÔN thắng biến môi trường có sẵn
 * (môi trường chạy có thể đã set sẵn ANTHROPIC_API_KEY rỗng → dotenv mặc định
 *  sẽ không ghi đè, khiến key trong .env bị bỏ qua).
 */
import * as dotenv from 'dotenv';

dotenv.config({ override: true });
