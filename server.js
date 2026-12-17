require('dotenv').config();
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const db = new Database(path.join(__dirname, 'database', 'library.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT);
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, phone TEXT, role TEXT NOT NULL DEFAULT 'member', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS books (id INTEGER PRIMARY KEY AUTOINCREMENT, isbn TEXT, title TEXT NOT NULL, author TEXT NOT NULL, publisher TEXT, published_year INTEGER, category_id INTEGER NOT NULL, shelf_code TEXT, cover_url TEXT, description TEXT, total_copies INTEGER NOT NULL DEFAULT 1, available_copies INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(category_id) REFERENCES categories(id));
CREATE TABLE IF NOT EXISTS loans (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, book_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', requested_at TEXT DEFAULT CURRENT_TIMESTAMP, borrowed_at TEXT, due_date TEXT, returned_at TEXT, processed_by INTEGER, FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(book_id) REFERENCES books(id), FOREIGN KEY(processed_by) REFERENCES users(id));
CREATE INDEX IF NOT EXISTS idx_loans_user_status ON loans(user_id,status);
`);
const categoryRows = [
['000','คอมพิวเตอร์ ความรู้ทั่วไป และบรรณารักษศาสตร์','คอมพิวเตอร์ ความรู้ทั่วไป และบรรณารักษศาสตร์'],
['100','ปรัชญา และจิตวิทยา','ปรัชญา จริยธรรม และจิตวิทยา'],['200','ศาสนา','ศาสนาและความเชื่อ'],['300','สังคมศาสตร์','สังคม การเมือง เศรษฐศาสตร์ กฎหมาย และการศึกษา'],['400','ภาษาศาสตร์','ภาษา พจนานุกรม และไวยากรณ์'],['500','วิทยาศาสตร์','คณิตศาสตร์ ฟิสิกส์ เคมี และชีววิทยา'],['600','เทคโนโลยีและวิทยาศาสตร์ประยุกต์','แพทยศาสตร์ วิศวกรรม เกษตร และอาหาร'],['700','ศิลปะและนันทนาการ','ศิลปะ ดนตรี กีฬา และการถ่ายภาพ'],['800','วรรณคดี','นวนิยาย เรื่องสั้น และบทกวี'],['900','ภูมิศาสตร์และประวัติศาสตร์','ภูมิศาสตร์ ประวัติศาสตร์ และชีวประวัติ']
];
const insertCat = db.prepare('INSERT OR IGNORE INTO categories(code,name,description) VALUES(?,?,?)');
categoryRows.forEach(x => insertCat.run(...x));
const adminEmail = (process.env.ADMIN_EMAIL || 'admin@library.local').toLowerCase();
if (!db.prepare('SELECT id FROM users WHERE email=?').get(adminEmail)) {
  db.prepare('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)').run(process.env.ADMIN_NAME || 'ผู้ดูแลระบบ', adminEmail, bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'Admin1234!', 10), 'admin');
}
if (db.prepare('SELECT COUNT(*) n FROM books').get().n === 0) {
  const add = db.prepare('INSERT INTO books(title,author,category_id,shelf_code,total_copies,available_copies,description) VALUES(?,?,?,?,?,?,?)');
  const samples = [
    ['พื้นฐานคอมพิวเตอร์','ฝ่ายวิชาการ', '000','000-001',3,'ความรู้เบื้องต้นเกี่ยวกับคอมพิวเตอร์'],
    ['จิตวิทยาแห่งความสุข','นักเขียนทั่วไป','100','100-001',2,'เรียนรู้การเข้าใจตนเองและผู้อื่น'],
    ['กฎหมายใกล้ตัว','ฝ่ายกฎหมาย','300','300-001',3,'ความรู้กฎหมายพื้นฐานในชีวิตประจำวัน'],
    ['ภาษาอังกฤษเพื่อการสื่อสาร','ฝ่ายภาษา','400','400-001',4,'ฝึกทักษะภาษาอังกฤษ'],
    ['วิทยาศาสตร์รอบตัว','ฝ่ายวิทยาศาสตร์','500','500-001',2,'วิทยาศาสตร์ในชีวิตประจำวัน'],
    ['ศิลปะสร้างสรรค์','ฝ่ายศิลปะ','700','700-001',2,'แนวคิดและการสร้างสรรค์งานศิลปะ'],
    ['วรรณกรรมเยาวชน','นักเขียนทั่วไป','800','800-001',3,'เรื่องอ่านส่งเสริมจินตนาการ'],
    ['ประวัติศาสตร์ไทย','ฝ่ายประวัติศาสตร์','900','900-001',2,'เรื่องราวประวัติศาสตร์ไทย']
  ];
  for (const s of samples) { const c=db.prepare('SELECT id FROM categories WHERE code=?').get(s[2]); add.run(s[0],s[1],c.id,s[3],s[4],s[4],s[5]); }
}
app.set('view engine','ejs'); app.set('views',path.join(__dirname,'views'));
app.use(express.urlencoded({extended:true})); app.use(express.static(path.join(__dirname,'public')));
app.use(session({secret:process.env.SESSION_SECRET || 'library-dev-secret-change-me',resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax',maxAge:8*60*60*1000}}));
app.use((req,res,next)=>{res.locals.user=req.session.user||null;res.locals.flash=req.session.flash||null;delete req.session.flash;next();});
const flash=(req,type,message)=>req.session.flash={type,message};
const auth=(req,res,next)=>req.session.user?next():(flash(req,'warning','กรุณาเข้าสู่ระบบก่อน'),res.redirect('/login'));
const admin=(req,res,next)=>req.session.user?.role==='admin'?next():(flash(req,'danger','หน้านี้สำหรับผู้ดูแลระบบ'),res.redirect('/'));
const member=(req,res,next)=>req.session.user?.role==='member'?next():(flash(req,'danger','หน้านี้สำหรับสมาชิก'),res.redirect('/'));
const wrap=fn=>(req,res,next)=>{try{fn(req,res,next);}catch(e){next(e);}};
const statuses={pending:'รออนุมัติ',borrowed:'กำลังยืม',overdue:'เกินกำหนด',return_requested:'รอตรวจรับคืน',returned:'คืนแล้ว',rejected:'ไม่อนุมัติ'};
app.locals.statusName=s=>statuses[s]||s;
app.get('/',(req,res)=>{const books=db.prepare(`SELECT b.*,c.code category_code,c.name category_name FROM books b JOIN categories c ON c.id=b.category_id ORDER BY b.id DESC LIMIT 8`).all();const categories=db.prepare('SELECT * FROM categories ORDER BY code').all();res.render('home',{books,categories});});
app.get('/register',(req,res)=>res.render('register'));
app.post('/register',wrap((req,res)=>{const {name,email,password,confirmPassword,phone}=req.body;const e=String(email||'').trim().toLowerCase();if(!name||!e||!password||String(password).length<8||password!==confirmPassword){flash(req,'danger','กรุณากรอกข้อมูลให้ครบ รหัสผ่านอย่างน้อย 8 ตัว และยืนยันรหัสผ่านให้ตรงกัน');return res.redirect('/register');}if(db.prepare('SELECT id FROM users WHERE email=?').get(e)){flash(req,'danger','อีเมลนี้ถูกใช้แล้ว');return res.redirect('/register');}db.prepare('INSERT INTO users(name,email,password,phone,role) VALUES(?,?,?,?,?)').run(name.trim(),e,bcrypt.hashSync(password,10),phone||null,'member');flash(req,'success','สมัครสมาชิกสำเร็จ เข้าสู่ระบบได้เลย');res.redirect('/login');}));
app.get('/login',(req,res)=>res.render('login'));
app.post('/login',wrap((req,res)=>{const e=String(req.body.email||'').trim().toLowerCase();const u=db.prepare('SELECT * FROM users WHERE email=?').get(e);if(!u||!bcrypt.compareSync(req.body.password||'',u.password)){flash(req,'danger','อีเมลหรือรหัสผ่านไม่ถูกต้อง');return res.redirect('/login');}req.session.user={id:u.id,name:u.name,email:u.email,role:u.role};res.redirect(u.role==='admin'?'/admin':'/member');}));
app.post('/logout',auth,(req,res)=>req.session.destroy(()=>res.redirect('/')));
app.get('/books',(req,res)=>{const q=String(req.query.q||'').trim(),category=String(req.query.category||'');let sql='SELECT b.*,c.code category_code,c.name category_name FROM books b JOIN categories c ON c.id=b.category_id WHERE 1=1',args=[];if(q){sql+=' AND (b.title LIKE ? OR b.author LIKE ? OR b.isbn LIKE ? OR b.shelf_code LIKE ?)';args.push(...Array(4).fill('%'+q+'%'));}if(category){sql+=' AND c.code=?';args.push(category);}sql+=' ORDER BY b.title';res.render('books',{books:db.prepare(sql).all(...args),categories:db.prepare('SELECT * FROM categories ORDER BY code').all(),q,category});});
app.get('/books/:id',(req,res)=>{const book=db.prepare('SELECT b.*,c.code category_code,c.name category_name FROM books b JOIN categories c ON c.id=b.category_id WHERE b.id=?').get(req.params.id);if(!book)return res.status(404).render('404');res.render('book',{book});});
app.get('/member',auth,member,(req,res)=>{const uid=req.session.user.id;const stats={total:db.prepare('SELECT COUNT(*) n FROM loans WHERE user_id=?').get(uid).n,pending:db.prepare("SELECT COUNT(*) n FROM loans WHERE user_id=? AND status='pending'").get(uid).n,active:db.prepare("SELECT COUNT(*) n FROM loans WHERE user_id=? AND status IN ('borrowed','overdue','return_requested')").get(uid).n,returned:db.prepare("SELECT COUNT(*) n FROM loans WHERE user_id=? AND status='returned'").get(uid).n};const loans=db.prepare('SELECT l.*,b.title,b.author,b.shelf_code,c.code category_code FROM loans l JOIN books b ON b.id=l.book_id JOIN categories c ON c.id=b.category_id WHERE l.user_id=? ORDER BY l.id DESC').all(uid);res.render('member',{stats,loans});});
app.post('/member/borrow/:id',auth,member,wrap((req,res)=>{const book=db.prepare('SELECT * FROM books WHERE id=?').get(req.params.id);if(!book||book.available_copies<1){flash(req,'warning','หนังสือไม่มีเล่มพร้อมให้ยืม');return res.redirect('/books');}const active=db.prepare("SELECT id FROM loans WHERE user_id=? AND book_id=? AND status IN ('pending','borrowed','overdue','return_requested')").get(req.session.user.id,book.id);if(active){flash(req,'warning','คุณมีรายการยืมหรือคำขอหนังสือเล่มนี้อยู่แล้ว');return res.redirect('/books/'+book.id);}db.prepare("INSERT INTO loans(user_id,book_id,status) VALUES(?,?,'pending')").run(req.session.user.id,book.id);flash(req,'success','ส่งคำขอยืมแล้ว กรุณารอผู้ดูแลอนุมัติ');res.redirect('/member');}));
app.post('/member/return/:id',auth,member,wrap((req,res)=>{const r=db.prepare("UPDATE loans SET status='return_requested' WHERE id=? AND user_id=? AND status IN ('borrowed','overdue')").run(req.params.id,req.session.user.id);flash(req,r.changes?'success':'warning',r.changes?'ส่งคำขอคืนหนังสือแล้ว':'ไม่พบรายการที่แจ้งคืนได้');res.redirect('/member');}));
app.get('/admin',auth,admin,(req,res)=>{const stats={books:db.prepare('SELECT COUNT(*) n FROM books').get().n,members:db.prepare("SELECT COUNT(*) n FROM users WHERE role='member'").get().n,pending:db.prepare("SELECT COUNT(*) n FROM loans WHERE status='pending'").get().n,active:db.prepare("SELECT COUNT(*) n FROM loans WHERE status IN ('borrowed','overdue','return_requested')").get().n,overdue:db.prepare("SELECT COUNT(*) n FROM loans WHERE status='overdue' OR (status='borrowed' AND due_date<date('now'))").get().n};const recent=db.prepare('SELECT l.*,u.name member_name,b.title FROM loans l JOIN users u ON u.id=l.user_id JOIN books b ON b.id=l.book_id ORDER BY l.id DESC LIMIT 8').all();res.render('admin',{stats,recent});});
app.get('/admin/books',auth,admin,(req,res)=>res.render('admin-books',{books:db.prepare('SELECT b.*,c.code category_code,c.name category_name FROM books b JOIN categories c ON c.id=b.category_id ORDER BY b.id DESC').all()}));
app.get('/admin/books/new',auth,admin,(req,res)=>res.render('book-form',{book:null,categories:db.prepare('SELECT * FROM categories ORDER BY code').all()}));
app.post('/admin/books',auth,admin,wrap((req,res)=>{const b=req.body,total=Math.max(1,Number(b.total_copies)||1);if(!b.title||!b.author||!b.category_id){flash(req,'danger','กรุณากรอกชื่อหนังสือ ผู้แต่ง และหมวดหมู่');return res.redirect('/admin/books/new');}db.prepare('INSERT INTO books(isbn,title,author,publisher,published_year,category_id,shelf_code,cover_url,description,total_copies,available_copies) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(b.isbn||null,b.title,b.author,b.publisher||null,b.published_year||null,b.category_id,b.shelf_code||null,b.cover_url||null,b.description||null,total,total);flash(req,'success','เพิ่มหนังสือเรียบร้อย');res.redirect('/admin/books');}));
app.get('/admin/books/:id/edit',auth,admin,(req,res)=>{const book=db.prepare('SELECT * FROM books WHERE id=?').get(req.params.id);if(!book)return res.status(404).render('404');res.render('book-form',{book,categories:db.prepare('SELECT * FROM categories ORDER BY code').all()});});
app.post('/admin/books/:id/edit',auth,admin,wrap((req,res)=>{const old=db.prepare('SELECT * FROM books WHERE id=?').get(req.params.id);if(!old)return res.status(404).render('404');const b=req.body,total=Math.max(Number(b.total_copies)||1,old.total_copies-old.available_copies),available=total-(old.total_copies-old.available_copies);db.prepare('UPDATE books SET isbn=?,title=?,author=?,publisher=?,published_year=?,category_id=?,shelf_code=?,cover_url=?,description=?,total_copies=?,available_copies=? WHERE id=?').run(b.isbn||null,b.title,b.author,b.publisher||null,b.published_year||null,b.category_id,b.shelf_code||null,b.cover_url||null,b.description||null,total,available,req.params.id);flash(req,'success','แก้ไขหนังสือแล้ว');res.redirect('/admin/books');}));
app.post('/admin/books/:id/delete',auth,admin,wrap((req,res)=>{if(db.prepare('SELECT id FROM loans WHERE book_id=?').get(req.params.id)){flash(req,'danger','ลบไม่ได้เพราะหนังสือมีประวัติการยืม');return res.redirect('/admin/books');}db.prepare('DELETE FROM books WHERE id=?').run(req.params.id);flash(req,'success','ลบหนังสือแล้ว');res.redirect('/admin/books');}));
app.get('/admin/loans',auth,admin,(req,res)=>{const status=String(req.query.status||'');let sql='SELECT l.*,u.name member_name,u.email,b.title,b.shelf_code,c.code category_code FROM loans l JOIN users u ON u.id=l.user_id JOIN books b ON b.id=l.book_id JOIN categories c ON c.id=b.category_id';const args=[];if(status){sql+=' WHERE l.status=?';args.push(status);}sql+=' ORDER BY l.id DESC';res.render('admin-loans',{loans:db.prepare(sql).all(...args),status});});
app.post('/admin/loans/:id/approve',auth,admin,wrap((req,res)=>{const loan=db.prepare("SELECT * FROM loans WHERE id=? AND status='pending'").get(req.params.id);if(!loan){flash(req,'warning','ไม่พบคำขอที่รออนุมัติ');return res.redirect('/admin/loans');}const book=db.prepare('SELECT * FROM books WHERE id=?').get(loan.book_id);if(!book||book.available_copies<1){flash(req,'danger','หนังสือไม่มีเล่มพร้อมให้ยืม');return res.redirect('/admin/loans');}const due=new Date();due.setDate(due.getDate()+14);const dueDate=due.toISOString().slice(0,10);const tx=db.transaction(()=>{db.prepare('UPDATE books SET available_copies=available_copies-1 WHERE id=?').run(book.id);db.prepare("UPDATE loans SET status='borrowed',borrowed_at=datetime('now','localtime'),due_date=?,processed_by=? WHERE id=?").run(dueDate,req.session.user.id,loan.id);});tx();flash(req,'success','อนุมัติแล้ว กำหนดคืนภายใน 14 วัน');res.redirect('/admin/loans');}));
app.post('/admin/loans/:id/reject',auth,admin,wrap((req,res)=>{const r=db.prepare("UPDATE loans SET status='rejected',processed_by=? WHERE id=? AND status='pending'").run(req.session.user.id,req.params.id);flash(req,r.changes?'success':'warning',r.changes?'ปฏิเสธคำขอแล้ว':'ไม่พบคำขอ');res.redirect('/admin/loans');}));
app.post('/admin/loans/:id/complete-return',auth,admin,wrap((req,res)=>{const loan=db.prepare("SELECT * FROM loans WHERE id=? AND status IN ('borrowed','overdue','return_requested')").get(req.params.id);if(!loan){flash(req,'warning','รายการนี้ไม่สามารถรับคืนได้');return res.redirect('/admin/loans');}const tx=db.transaction(()=>{db.prepare("UPDATE loans SET status='returned',returned_at=datetime('now','localtime'),processed_by=? WHERE id=?").run(req.session.user.id,loan.id);db.prepare('UPDATE books SET available_copies=MIN(total_copies,available_copies+1) WHERE id=?').run(loan.book_id);});tx();flash(req,'success','บันทึกการคืนหนังสือเรียบร้อย');res.redirect('/admin/loans');}));
app.get('/admin/members',auth,admin,(req,res)=>res.render('admin-members',{members:db.prepare("SELECT u.id,u.name,u.email,u.phone,u.created_at,COUNT(l.id) loan_count FROM users u LEFT JOIN loans l ON l.user_id=u.id WHERE u.role='member' GROUP BY u.id ORDER BY u.id DESC").all()}));
app.get('/admin/categories',auth,admin,(req,res)=>res.render('admin-categories',{categories:db.prepare('SELECT c.*,COUNT(b.id) book_count FROM categories c LEFT JOIN books b ON b.category_id=c.id GROUP BY c.id ORDER BY c.code').all()}));
app.use((req,res)=>res.status(404).render('404'));
app.use((err,req,res,next)=>{console.error(err);if(res.headersSent)return next(err);res.status(500).render('error',{message:process.env.NODE_ENV==='production'?'เกิดข้อผิดพลาดในระบบ':err.message});});
app.listen(PORT,()=>console.log(`Library app running at http://localhost:${PORT}`));
