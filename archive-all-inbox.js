/*
🚀 使用步驟
1. 開啟 Google Apps Script
  * 前往 script.google.com
  * 點擊「新專案」
2. 貼上程式碼
  * 刪除預設的 myFunction()
  * 貼上我提供的完整程式碼
    💡 程式會自動封存「三天前」之前的所有收件匣郵件
    例如今天是 12/5，就會封存 12/2 之前的郵件
    📌 如需自訂天數，修改下方的 DAYS_TO_KEEP 常數
3. 授權權限
  * 點擊「執行」按鈕
  * 授權腳本存取你的 Gmail
4. 執行函數
  * 大量郵件：執行 archiveAllInboxWithTrigger
  * 少量郵件：執行 archiveAllInboxSimple
  
*/

// ==================== 設定區 ====================
// 保留最近幾天的郵件在收件匣（預設: 3 天）
// 例如設為 7 表示只封存 7 天前的郵件
const DAYS_TO_KEEP = 3;
// =================================================

/**
 * 取得要封存的日期（今天往前推算 DAYS_TO_KEEP 天）
 * @returns {string} 格式化的日期字串 'YYYY/MM/DD'
 */
function getArchiveDate() {
  const today = new Date();
  const archiveDate = new Date(today);
  archiveDate.setDate(today.getDate() - DAYS_TO_KEEP);
  
  const year = archiveDate.getFullYear();
  const month = String(archiveDate.getMonth() + 1).padStart(2, '0');
  const day = String(archiveDate.getDate()).padStart(2, '0');
  
  return year + '/' + month + '/' + day;
}

/**
 * 主函數：大量郵件適用（會自動分批處理）
 * 使用觸發器分段執行，避免超時
 */
function archiveAllInboxWithTrigger() {
  const beforeDate = getArchiveDate();
  
  Logger.log('📅 今天: ' + new Date().toLocaleDateString());
  Logger.log('📅 將封存 ' + beforeDate + ' 之前的所有收件匣郵件（保留最近 ' + DAYS_TO_KEEP + ' 天）');
  Logger.log('開始執行...');
  
  // 開始執行封存
  executeArchive(beforeDate);
}

/**
 * 簡化版：少量郵件適用（一次性處理完成）
 * 不使用觸發器，適合幾百到幾千封郵件
 */
function archiveAllInboxSimple() {
  const beforeDate = getArchiveDate();
  
  const batchSize = 100;
  let totalArchived = 0;
  const searchQuery = 'in:inbox before:' + beforeDate;
  
  Logger.log('📅 今天: ' + new Date().toLocaleDateString());
  Logger.log('📅 封存日期: ' + beforeDate + ' 之前（保留最近 ' + DAYS_TO_KEEP + ' 天）');
  Logger.log('搜尋條件: ' + searchQuery);
  
  try {
    let threads;
    do {
      threads = GmailApp.search(searchQuery, 0, batchSize);
      
      if (threads.length > 0) {
        GmailApp.moveThreadsToArchive(threads);
        totalArchived += threads.length;
        Logger.log('已封存 ' + threads.length + ' 封郵件，累計: ' + totalArchived);
        Utilities.sleep(500);
      }
    } while (threads.length > 0);
    
    Logger.log('✅ 完成！總共封存了 ' + totalArchived + ' 封郵件');
    
  } catch (error) {
    Logger.log('❌ 錯誤: ' + error.toString());
    Logger.log('已成功封存 ' + totalArchived + ' 封郵件');
    throw error;
  }
}

/**
 * 實際執行封存的函數（內部函數，不需手動執行）
 * @param {string} beforeDate - 日期格式: 'YYYY-MM-DD' 或 'YYYY/MM/DD'
 */
function executeArchive(beforeDate) {
  const batchSize = 100;
  const maxRunTime = 4 * 60 * 1000; // 4 分鐘（避免 6 分鐘超時）
  const startTime = new Date().getTime();
  let totalArchived = 0;
  
  const searchQuery = 'in:inbox before:' + beforeDate;
  Logger.log('搜尋條件: ' + searchQuery);
  Logger.log('開始時間: ' + new Date().toLocaleString());
  
  try {
    while (new Date().getTime() - startTime < maxRunTime) {
      const threads = GmailApp.search(searchQuery, 0, batchSize);
      
      if (threads.length === 0) {
        Logger.log('✅ 所有符合條件的郵件已封存完成！');
        Logger.log('總共封存了 ' + totalArchived + ' 封 ' + beforeDate + ' 之前的郵件');
        
        // 清理觸發器和屬性
        deleteTriggers('continueArchive');
        try {
          PropertiesService.getScriptProperties().deleteProperty('ARCHIVE_BEFORE_DATE');
        } catch (e) {
          // 忽略清理錯誤
        }
        return;
      }
      
      GmailApp.moveThreadsToArchive(threads);
      totalArchived += threads.length;
      Logger.log('已封存 ' + threads.length + ' 封郵件，累計: ' + totalArchived);
      
      // 短暫延遲避免 API 限制
      Utilities.sleep(500);
    }
    
    // 時間快到了，設定觸發器繼續執行
    Logger.log('⏰ 已處理 ' + totalArchived + ' 封郵件，設定觸發器以繼續...');
    createTrigger(beforeDate);
    
  } catch (error) {
    Logger.log('❌ 錯誤: ' + error.toString());
    throw error;
  }
}

/**
 * 觸發器自動執行的函數（不需手動執行）
 */
function continueArchive() {
  // 從觸發器屬性讀取日期
  let beforeDate;
  try {
    const properties = PropertiesService.getScriptProperties();
    beforeDate = properties.getProperty('ARCHIVE_BEFORE_DATE');
  } catch (e) {
    // 如果讀取失敗，重新計算日期
    beforeDate = getArchiveDate();
  }
  
  if (!beforeDate) {
    beforeDate = getArchiveDate();
  }
  
  Logger.log('觸發器繼續執行，日期: ' + beforeDate);
  executeArchive(beforeDate);
}

/**
 * 建立時間觸發器
 * @param {string} beforeDate - 要傳遞給下次執行的日期
 */
function createTrigger(beforeDate) {
  try {
    // 先刪除舊的觸發器
    deleteTriggers('continueArchive');
    
    // 儲存日期供觸發器使用
    try {
      PropertiesService.getScriptProperties().setProperty('ARCHIVE_BEFORE_DATE', beforeDate);
    } catch (e) {
      Logger.log('警告：無法儲存日期，但會繼續執行');
    }
    
    // 建立新的觸發器（1 分鐘後執行）
    ScriptApp.newTrigger('continueArchive')
      .timeBased()
      .after(1 * 60 * 1000)
      .create();
      
    Logger.log('✓ 觸發器已建立，將於 1 分鐘後繼續執行');
  } catch (error) {
    Logger.log('建立觸發器時發生錯誤: ' + error.toString());
    throw error;
  }
}

/**
 * 刪除指定函數的所有觸發器
 */
function deleteTriggers(functionName) {
  try {
    const triggers = ScriptApp.getProjectTriggers();
    let deleted = 0;
    
    for (let i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === functionName) {
        ScriptApp.deleteTrigger(triggers[i]);
        deleted++;
      }
    }
    
    if (deleted > 0) {
      Logger.log('已刪除 ' + deleted + ' 個觸發器');
    }
  } catch (error) {
    Logger.log('刪除觸發器時發生錯誤: ' + error.toString());
  }
}

/**
 * 手動清理所有觸發器和屬性
 * 如果程式執行中斷或出錯，可以執行此函數清理
 */
function cleanupAll() {
  deleteTriggers('continueArchive');
  try {
    PropertiesService.getScriptProperties().deleteProperty('ARCHIVE_BEFORE_DATE');
  } catch (e) {
    // 忽略錯誤
  }
  Logger.log('✅ 已清理所有觸發器和屬性');
}