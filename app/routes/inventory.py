from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from fastapi.responses import HTMLResponse
# 根據你的專案結構，db.py 應該在 app 目錄下
from app.db import get_rows, exec_sql 

router = APIRouter(prefix="/api/v1/inventory", tags=["Inventory"])

class UpdateQtyRequest(BaseModel):
    items_key: int
    actual_qty: float

# 1. 取得未歸檔盤點清單
@router.get("/lists")
async def list_inventories():
    sql = "SELECT StockInventoryKey, StockInventoryDate, Inspector, Remark FROM stockinventory WHERE ArchivedDate IS NULL"
    return get_rows(sql)

# 2. 取得明細
@router.get("/items/{inv_key}")
async def list_items(inv_key: int):
    sql = """
        SELECT i.StockInventoryItemsKey, m.MedicineName, m.MedicineCode, 
               i.Quantity as BookQty, i.InventoryQuantity as InvQty, i.Location
        FROM stockinventory_items i
        JOIN medicine m ON i.MedicineKey = m.MedicineKey
        WHERE i.StockInventoryKey = %s
        ORDER BY i.Location ASC, m.MedicineName ASC
    """
    rows = get_rows(sql, (inv_key,))
    for r in rows:
        r['BookQty'] = float(r['BookQty']) if r['BookQty'] else 0.0
        r['InvQty'] = float(r['InvQty']) if r['InvQty'] else 0.0
    return rows

# 3. 更新盤點量
@router.post("/update")
async def update_item(data: UpdateQtyRequest):
    sql = "UPDATE stockinventory_items SET InventoryQuantity = %s WHERE StockInventoryItemsKey = %s"
    rowcount = exec_sql(sql, (data.actual_qty, data.items_key))
    if rowcount == 0:
        raise HTTPException(status_code=404, detail="Update failed")
    return {"status": "ok"}