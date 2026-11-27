// این فایل از public/app-shell.html سابق ساخته شده و حالا خود کامپوننت React است.
// منطق تعاملی هنوز در src/main.ts است و بعد از mount به همین DOM وصل می‌شود.
/* eslint-disable @next/next/no-img-element, @next/next/no-html-link-for-pages */
export default function PortalShell() {
  return (
    <>
      <div className="local-save-badge" id="sync-status-badge" role="status">● متصل به سرور</div>
      <div className="app-shell" id="app-shell-root">
        <aside className="sidebar">
          <a className="brand" href="/" aria-label="صفحه اصلی">
            <img className="brand-logo" src="/dibino-logo.png" alt="لوگوی فضای کاری" />
            <span><small id="brand-subtitle">اتاق کار تیم</small></span>
          </a>
          <div className="workspace-switch">
            <span className="workspace-icon" id="workspace-badge">پ</span>
            <span>
              <b id="workspace-name">اتاق کار تیم</b>
              <small id="workspace-subtitle">فضای کاری پروژه‌ها</small>
            </span>
          </div>
          <nav className="main-nav" aria-label="ناوبری اصلی">
            <button type="button" className="nav-item active" data-view="overview">
              <span className="nav-icon">◫</span>
              <span className="nav-label">نمای کلی</span>
              <kbd className="nav-count shortcut-hint" data-shortcut="1">Ctrl 1</kbd>
            </button>
            <button type="button" className="nav-item" data-view="projects">
              <span className="nav-icon">▦</span>
              <span className="nav-label">همه پروژه‌ها</span>
              <span className="nav-badge" id="project-count">۰</span>
              <kbd className="nav-count shortcut-hint" data-shortcut="2">Ctrl 2</kbd>
            </button>
            <button type="button" className="nav-item" data-view="timeline">
              <span className="nav-icon">◷</span>
              <span className="nav-label">زمان‌بندی</span>
              <kbd className="nav-count shortcut-hint" data-shortcut="3">Ctrl 3</kbd>
            </button>
            <button type="button" className="nav-item" data-view="milestones">
              <span className="nav-icon">⚑</span>
              <span className="nav-label">مایلستون‌ها</span>
              <kbd className="nav-count shortcut-hint" data-shortcut="4">Ctrl 4</kbd>
            </button>
          </nav>
          <div className="nav-section-head"><span>دسته‌های پروژه</span></div>
          <button type="button" className="space-item" data-team-filter="برنامه‌نویسی">
            <span className="space-dot dot-violet"></span>
برنامه‌نویسی و توسعه          </button>
          <button type="button" className="space-item" data-team-filter="سایت">
            <span className="space-dot dot-green"></span>
پروژه‌های سایت و سئو          </button>
          <button type="button" className="space-item" data-team-filter="داخلی">
            <span className="space-dot dot-orange"></span>
امور داخلی و پشتیبانی          </button>
          <div className="sidebar-bottom">
            <div className="help-card">
              <span className="help-spark">✳</span>
              <div>
                <b id="help-card-title">پورتال مدیریت پروژه‌ها</b>
                <small id="help-card-subtitle">پروژه‌ها، زمان‌بندی و تحویل‌ها در یک نگاه.</small>
              </div>
            </div>
            <button type="button" className="nav-item settings-open">
              <span className="nav-icon">⚙</span>
              <span>تنظیمات و برچسب‌ها</span>
            </button>
            <div className="profile-mini">
              <span className="avatar avatar-me" id="current-user-avatar">ک</span>
              <span>
                <b id="current-user-name">کاربر</b>
                <small id="current-user-role">اعضای تیم</small>
              </span>
            </div>
          </div>
        </aside>
        <main className="main-content">
          <header className="topbar">
            <div className="breadcrumbs">
              <span>فضای کاری</span>
              <b>/</b>
              <strong id="crumb-title">نمای کلی</strong>
            </div>
            <div className="top-actions">
              <button className="icon-button theme-toggle" id="theme-toggle" type="button" aria-label="فعال‌کردن حالت روشن" title="حالت روشن">☼</button>
              <span className="top-divider"></span>
              <span className="manager-chip">
                <span className="avatar avatar-me avatar-top" id="topbar-user-avatar">ک</span>
                <b id="topbar-user-name">کاربر</b>
              </span>
              <button className="secondary-button logout-button" id="logout-button" type="button">خروج</button>
            </div>
          </header>
          <section className="page-wrap">
            <div className="greeting-row">
              <div>
                <div className="eyebrow">
                  <span className="eyebrow-dot"></span>
                  <span id="today-date"></span>
                  <span className="eyebrow-sep">·</span>
                  <span>هفته‌ای پُربازده داشته باشید</span>
                </div>
                <h1 id="page-title">نمای کلی پروژه‌ها                   <span className="wave">✳</span></h1>
                <p className="page-subtitle">نبض همه‌ی کارها، زمان‌بندی و نقاط عطف در یک نگاه.</p>
              </div>
              <div className="header-actions">
                <button type="button" className="secondary-button" id="manage-customers">
                  <span>♙</span>
 مشتری‌ها                </button>
                <button type="button" className="secondary-button" id="manage-labels">
                  <span>☷</span>
 تنظیمات و برچسب‌ها                </button>
                <button type="button" className="primary-button" id="add-project">
                  <span>＋</span>
 پروژه جدید                </button>
              </div>
            </div>
            <div className="stats-grid">
              <article className="stat-card stat-total">
                <div className="stat-top">
                  <span>پروژه‌های فعال</span>
                  <span className="stat-icon violet-icon">▦</span>
                </div>
                <div className="stat-value" id="stat-total">۰</div>
                <div className="stat-bottom">
                  <span className="stat-trend" id="stat-portfolio-badge">پورتفوی تیم</span>
                  <span>پروژه‌های ثبت‌شده</span>
                </div>
                <div className="stat-art art-orbit"></div>
              </article>
              <article className="stat-card">
                <div className="stat-top">
                  <span>در حال انجام</span>
                  <span className="stat-icon blue-icon">◉</span>
                </div>
                <div className="stat-value" id="stat-progress">۰</div>
                <div className="stat-bottom">
                  <span className="status-pill status-progress">
                    <i></i>
 طبق برنامه                  </span>
                  <span>
از                     <b id="stat-progress-total">۰</b>
 پروژه‌ی فعال                  </span>
                </div>
                <div className="stat-bar"><i id="stat-progress-bar" style={{ width: "0%" }}></i></div>
              </article>
              <article className="stat-card">
                <div className="stat-top">
                  <span>نیازمند توجه</span>
                  <span className="stat-icon orange-icon">⌁</span>
                </div>
                <div className="stat-value" id="stat-attention">۰</div>
                <div className="stat-bottom">
                  <span className="status-pill status-attention">
                    <i></i>
 پیگیری لازم                  </span>
                  <span>جلسه یا رفع ابهام</span>
                </div>
                <div className="stat-bar attention-bar"><i id="stat-attention-bar" style={{ width: "0%" }}></i></div>
              </article>
              <article className="stat-card">
                <div className="stat-top">
                  <span>مایلستون‌های ثبت‌شده</span>
                  <span className="stat-icon green-icon">⚑</span>
                </div>
                <div className="stat-value" id="stat-milestones">۰</div>
                <div className="stat-bottom">
                  <span className="stat-trend green-trend">در همه‌ی پروژه‌ها</span>
                  <span>نقاط عطف تعریف‌شده</span>
                </div>
                <div className="mini-calendar">
                  <span></span>
                  <span></span>
                  <span className="today"></span>
                  <span></span>
                  <span className="busy"></span>
                  <span></span>
                  <span></span>
                </div>
              </article>
            </div>
            <div className="content-grid">
              <section className="projects-panel">
                <div className="section-heading" id="projects-section-heading">
                  <div>
                    <div className="heading-title">
                      <h2 id="projects-panel-title">پروژه‌های شما</h2>
                      <span className="count-chip" id="visible-count">۰</span>
                    </div>
                    <p id="projects-panel-hint">برای تغییر ترتیب، کارت‌ها را بکشید و رها کنید.</p>
                  </div>
                  <button type="button" className="view-menu" id="view-toggle">
▦                     <span>نمای کارت‌ها</span>
 ⌄                  </button>
                </div>
                <div className="toolbar" id="projects-toolbar">
                  <div className="filter-tabs">
                    <button type="button" className="filter-tab selected" data-filter="all">همه                       <span id="count-all">۰</span></button>
                    <button type="button" className="filter-tab" data-filter="active">در حال انجام                       <span id="count-progress">۰</span></button>
                    <button type="button" className="filter-tab" data-filter="attention">نیازمند توجه                       <span id="count-attention">۰</span></button>
                    <button type="button" className="filter-tab" data-filter="done">تکمیل‌شده                       <span id="count-done">۰</span></button>
                    <button type="button" className="filter-tab" data-filter="archived">بایگانی                       <span id="count-archived">۰</span></button>
                  </div>
                  <div className="toolbar-tools">
                    <label className="search-box">
                      <span>⌕</span>
                      <input id="search" placeholder="جست‌وجوی پروژه..." />
                      <kbd className="shortcut-hint" data-shortcut="K">Ctrl K</kbd>
                    </label>
                    <button type="button" className="tool-button" id="sort-button" aria-pressed="false">↕                       <span>مرتب‌سازی</span></button>
                    <span className="filter-popover-host">
                      <button type="button" className="tool-button filter-button" aria-expanded="false" aria-controls="filter-panel">
☷                         <span>فیلتر</span>
                        <i className="filter-indicator" hidden></i>
                      </button>
                      <div className="filter-panel" id="filter-panel" hidden>
                        <label>
مشتری                          <select id="filter-customer" data-placeholder="همهٔ مشتریان">
                            <option value="">همهٔ مشتریان</option>
                          </select>
                        </label>
                        <label>
بخش                          <select id="filter-team" data-placeholder="همهٔ بخش‌ها">
                            <option value="">همهٔ بخش‌ها</option>
                          </select>
                        </label>
                        <label>
مرتب‌سازی نمایش                          <select id="filter-sort">
                            <option value="manual">ترتیب دستی (ذخیره‌شده)</option>
                            <option value="name">نام پروژه</option>
                            <option value="deadline">نزدیک‌ترین ددلاین</option>
                          </select>
                        </label>
                      </div>
                    </span>
                  </div>
                </div>
                <div className="active-filter-row" id="active-filter-row">
                  <span>نمایش بر اساس:</span>
                  <span className="filter-chip" id="active-filter-status">همه‌ی وضعیت‌ها</span>
                  <span className="filter-chip" id="active-filter-customer">همه‌ی مشتریان</span>
                  <span className="filter-chip" id="active-filter-query" hidden></span>
                  <button type="button" className="clear-filter">پاک کردن فیلترها</button>
                </div>
                <div className="project-grid" id="project-grid"></div>
                <div className="dedicated-view" id="timeline-view" hidden></div>
                <div className="dedicated-view" id="milestones-view" hidden></div>
                <div className="empty-state" id="empty-state" hidden>
                  <div>⌕</div>
                  <b>پروژه‌ای برای نمایش نیست</b>
                  <span>جست‌وجو یا فیلتر را پاک کنید، یا اولین پروژه را ثبت نمایید.</span>
                  <button id="empty-add-project" className="primary-button" type="button">＋ ساخت پروژه</button>
                </div>
                <div className="drag-hint" id="drag-hint">
                  <span>⠿</span>
 برای تغییر ترتیب، کارت را بکشید
                              <span className="hint-line"></span>
                  <button type="button" id="reset-order">بازگردانی چیدمان اولیه</button>
                </div>
              </section>
              <aside className="right-rail">
                <section className="rail-card focus-card">
                  <div className="rail-heading">
                    <div>
                      <h3>تمرکز این هفته</h3>
                      <span id="focus-count">موضوع‌های نیازمند توجه</span>
                    </div>
                  </div>
                  <div className="focus-list" id="focus-list"></div>
                  <button type="button" className="all-focus" data-open-view="projects">دیدن پروژه‌های نیازمند توجه                     <span>←</span></button>
                </section>
                <section className="rail-card milestone-card">
                  <div className="rail-heading">
                    <div>
                      <h3>مایلستون‌های پیش‌رو</h3>
                      <span>نزدیک‌ترین نقاط عطف</span>
                    </div>
                  </div>
                  <div className="milestone-list" id="milestone-list"></div>
                  <button type="button" className="all-focus" data-open-view="milestones">مشاهده‌ی همه مایلستون‌ها                     <span>←</span></button>
                </section>
                <section className="drive-callout">
                  <div className="drive-icon">↗</div>
                  <div>
                    <b>همه‌ی فایل‌ها یک‌جا</b>
                    <span>مستندات لینک‌شدهٔ پروژه‌ها</span>
                  </div>
                  <button type="button" aria-label="باز کردن پوشه مستندات">↗</button>
                  <div className="drive-decoration">◌</div>
                </section>
              </aside>
            </div>
            <footer className="page-footer">
              <span id="footer-copyright">© پورتال مدیریت پروژه‌ها</span>
              <span id="footer-sync-status">
                <i></i>
 ذخیره روی سرور              </span>
              <span id="footer-drive-hint">فایل‌ها فقط با لینک امن ذخیره می‌شوند</span>
            </footer>
          </section>
        </main>
      </div>
      {/* مودال جمع‌وجور ساخت پروژهٔ جدید (بدون نیاز به اسکرول برای دیدن دکمهٔ ثبت) */}
      <div className="modal-backdrop" id="modal-backdrop" hidden>
        <section className="project-modal compact-project-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div className="modal-header-fixed">
            <button type="button" className="modal-close" aria-label="بستن">×</button>
            <div className="modal-kicker">پروژه‌ی تازه</div>
            <h2 id="modal-title">پروژه جدید بسازید</h2>
          </div>
          <form id="project-form" className="compact-project-form">
            <div className="modal-body-scroll">
              <div className="project-form-grid compact-grid">
                <label>
نام پروژه *                  <input name="name" required placeholder="مثلاً طراحی وب‌سایت جدید" />
                </label>
                <label>
نام مشتری *                  <select name="client" required data-placeholder="جست‌وجو در مشتری‌های فعال" data-empty-text="مشتری فعالی ثبت نشده؛ از «مشتری‌ها» اضافه کنید">
                    <option value="">انتخاب مشتری فعال</option>
                  </select>
                </label>
                <label>
کد پروژه                  <input name="code" placeholder="تولید خودکار" maxLength={60} pattern={'[A-Za-z0-9_\\-]+'} data-error-pattern="کد پروژه فقط حروف لاتین، عدد، خط تیره و زیرخط می‌تواند داشته باشد." />
                </label>
                <label>
بخش
                              <select name="team">
                    <option>برنامه‌نویسی</option>
                    <option>سایت</option>
                    <option>سئو</option>
                    <option>داخلی</option>
                    <option>پشتیبانی</option>
                  </select>
                </label>
                <label>
مرحله پورتفوی
                              <select name="stage" defaultValue="in-progress">
                    <option value="prd">PRD</option>
                    <option value="pricing">قیمت‌دهی</option>
                    <option value="order">ثبت سفارش</option>
                    <option value="in-progress">در حال توسعه</option>
                    <option value="handover">در حال تحویل</option>
                    <option value="support">پشتیبانی</option>
                    <option value="paused">متوقف</option>
                    <option value="awaiting-payment">در انتظار تسویه</option>
                    <option value="completed">انجام‌شده</option>
                  </select>
                </label>
                <label>
مالک پروژه                  <input name="owner" placeholder="نام همکار مسئول" />
                </label>
                <label>
تاریخ ثبت (شمسی)                  <input name="registeredAt" type="text" data-jalali-date autoComplete="off" placeholder="۱۴۰۵/۰۹/۰۵" />
                </label>
                <label>
ددلاین نهایی (شمسی)                  <input name="finalDeadline" type="text" data-jalali-date data-after="registeredAt" autoComplete="off" placeholder="۱۴۰۵/۱۰/۱۵" />
                </label>
              </div>
              <details className="modal-advanced-details">
                <summary>تنظیمات تکمیلی (مدیر فنی، برچسب‌ها، امتیاز اولویت، اسناد و یادداشت)</summary>
                <div className="project-form-grid compact-grid">
                  <label>
مدیر فنی                    <input name="technicalManager" placeholder="نام مدیر فنی" />
                  </label>
                  <label>
URL لوگو (فقط لینک)                    <input name="logoUrl" type="url" placeholder="https://..." />
                  </label>
                  <div className="project-form-wide picker-field">
                    <span className="picker-field-label" id="project-labels-label">برچسب‌ها</span>
                    <div id="project-label-picker" aria-labelledby="project-labels-label"></div>
                  </div>
                  <label>
فوریت (۱ تا ۵)                    <select name="urgency">
                      <option value="">ثبت نشده</option>
                      <option>1</option>
                      <option>2</option>
                      <option>3</option>
                      <option>4</option>
                      <option>5</option>
                    </select>
                  </label>
                  <label>
ارزش امتیازی (۱ تا ۵)                    <select name="value">
                      <option value="">ثبت نشده</option>
                      <option>1</option>
                      <option>2</option>
                      <option>3</option>
                      <option>4</option>
                      <option>5</option>
                    </select>
                  </label>
                  <label>
ریسک (۱ تا ۵)                    <select name="risk">
                      <option value="">ثبت نشده</option>
                      <option>1</option>
                      <option>2</option>
                      <option>3</option>
                      <option>4</option>
                      <option>5</option>
                    </select>
                  </label>
                  <label>
وابستگی (۱ تا ۵)                    <select name="dependency">
                      <option value="">ثبت نشده</option>
                      <option>1</option>
                      <option>2</option>
                      <option>3</option>
                      <option>4</option>
                      <option>5</option>
                    </select>
                  </label>
                  <label>
لینک PRD                    <input name="prd" type="url" placeholder="https://drive.google.com/..." />
                  </label>
                  <label>
وضعیت PRD                    <select name="prdStatus">
                      <option value="undefined">تعریف نشده</option>
                      <option value="drafting">در حال نگارش</option>
                      <option value="awaiting-approval">در انتظار تأیید</option>
                      <option value="approved">تأیید شده</option>
                    </select>
                  </label>
                  <label>
لینک توافق‌نامه                    <input name="agreementUrl" type="url" placeholder="https://drive.google.com/..." />
                  </label>
                  <label>
وضعیت توافق‌نامه                    <select name="agreementStatus">
                      <option value="none">ندارد</option>
                      <option value="sent">ارسال شده</option>
                      <option value="signed">امضا شده</option>
                    </select>
                  </label>
                  <label className="project-form-wide">
پوشهٔ پروژه در Drive                    <input name="driveFolderUrl" type="url" placeholder="https://drive.google.com/..." />
                  </label>
                  <label className="project-form-wide">
یادداشت پروژه                    <textarea name="description" rows={2} placeholder="اطلاعات غیرمحرمانهٔ پروژه"></textarea>
                  </label>
                </div>
              </details>
            </div>
            <datalist id="project-customers"></datalist>
            <div className="modal-actions modal-footer-fixed">
              <button type="button" className="secondary-button modal-cancel">لغو</button>
              <button type="submit" className="primary-button">＋ ساخت پروژه</button>
            </div>
          </form>
        </section>
      </div>
      {/* مودال مدیریت مشتری‌ها */}
      <div className="modal-backdrop" id="customer-backdrop" hidden>
        <section className="project-modal labels-modal" role="dialog" aria-modal="true" aria-labelledby="customer-title">
          <button type="button" className="customer-close modal-close" aria-label="بستن">×</button>
          <div className="modal-kicker">اطلاعات غیرمحرمانهٔ مشتری</div>
          <h2 id="customer-title">مدیریت مشتری‌ها</h2>
          <p>مشتری را بسازید یا ویرایش کنید. بایگانی، رابطهٔ پروژه‌های قبلی را حذف نمی‌کند.</p>
          <div className="label-manager-list" id="customer-list"></div>
          <form id="customer-form" className="label-create-form">
            <input type="hidden" name="id" />
            <label>
نام مشتری *              <input name="name" required maxLength={140} />
            </label>
            <label>
تلفن اصلی              <input name="phone" type="tel" maxLength={40} pattern={'[0-9۰-۹+\\(\\)\\- ]{7,20}'} data-error-pattern="شمارهٔ تلفن معتبر نیست (فقط رقم، فاصله، + و خط تیره؛ ۷ تا ۲۰ نویسه)." />
            </label>
            <label>
نمایندهٔ مشتری              <input name="representative" />
            </label>
            <label className="project-form-wide">
یادداشت غیرمحرمانه              <textarea name="notes" rows={2}></textarea>
            </label>
            <div className="modal-actions">
              <button type="submit" className="primary-button">ذخیرهٔ مشتری</button>
              <button type="button" className="secondary-button" id="customer-form-reset">پاک‌کردن فرم</button>
            </div>
          </form>
        </section>
      </div>
      {/* مودال تنظیمات فضای کاری، برچسب‌ها و رنگ تب‌ها */}
      <div className="modal-backdrop" id="labels-backdrop" hidden>
        <section className="project-modal labels-modal" role="dialog" aria-modal="true" aria-labelledby="labels-title">
          <button type="button" className="labels-close modal-close" aria-label="بستن">×</button>
          <div className="modal-kicker">شخصی‌سازی فضای کاری</div>
          <h2 id="labels-title">تنظیمات، برچسب‌ها و رنگ تب‌ها</h2>
          <p>نام فضای کاری، متن فوتر، برچسب‌ها و رنگ تب‌ها را بدون نیاز به تغییر کد تنظیم کنید.</p>
          <form id="workspace-settings-form" className="tab-color-settings">
            <label>
نام فضای کاری              <input name="workspaceName" required />
            </label>
            <label>
زیرعنوان              <input name="workspaceSubtitle" />
            </label>
            <label>
پیشوند کد پروژه (انگلیسی)              <input name="codePrefix" maxLength={10} placeholder="PRJ" />
            </label>
            <label>
متن فوتر              <input name="footerLabel" />
            </label>
            <button type="submit" className="secondary-button">ذخیرهٔ تنظیمات فضای کاری</button>
          </form>
          <form id="tab-color-form" className="tab-color-settings">
            <label>
رنگ تب اقدام‌ها
                      <select name="actions">
                <option value="orange">نارنجی</option>
                <option value="copper">مسی</option>
                <option value="brown">قهوه‌ای</option>
                <option value="sand">کهربایی</option>
              </select>
            </label>
            <label>
رنگ تب جلسه‌ها
                      <select name="meetings">
                <option value="copper">مسی</option>
                <option value="orange">نارنجی</option>
                <option value="brown">قهوه‌ای</option>
                <option value="sand">کهربایی</option>
              </select>
            </label>
            <button type="submit" className="secondary-button">ذخیرهٔ رنگ تب‌ها</button>
          </form>
          <div className="label-manager-list" id="label-manager-list"></div>
          <form id="label-form" className="label-create-form">
            <label>
عنوان برچسب              <input name="label" required maxLength={50} placeholder="مثلاً نیازمند بازبینی" />
            </label>
            <label>
رنگ
                      <select name="color">
                <option value="orange">نارنجی</option>
                <option value="red">قرمز آجری</option>
                <option value="brown">قهوه‌ای</option>
                <option value="sand">کهربایی</option>
                <option value="green">سبز</option>
                <option value="blue">آبی</option>
              </select>
            </label>
            <button type="submit" className="primary-button">＋ افزودن برچسب</button>
          </form>
        </section>
      </div>
      {/* پنل جزئیات پروژه */}
      <div className="drawer-backdrop" id="drawer-backdrop" hidden>
        <aside className="project-drawer" id="project-drawer"></aside>
      </div>
      {/* صفحه ورود امن کاربر */}
      <div className="modal-backdrop auth-backdrop" id="auth-backdrop" hidden>
        <section className="project-modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
          <div className="modal-kicker">احراز هویت امن</div>
          <h2 id="auth-title">ورود به فضای کاری</h2>
          <p>برای دسترسی به پروژه‌ها و همگام‌سازی با سرور وارد حساب کاربری خود شوید.</p>
          <form id="auth-form">
            <label>
نام کاربری              <input name="username" required autoComplete="username" placeholder="نام کاربری" />
            </label>
            <label>
رمز عبور              <input name="password" type="password" required autoComplete="current-password" placeholder="••••••••" />
            </label>
            <p className="auth-error" id="auth-error" hidden></p>
            <p className="auth-dev-hint" id="auth-dev-hint" hidden></p>
            <div className="modal-actions">
              <button type="submit" className="primary-button">ورود به سامانه</button>
            </div>
          </form>
        </section>
      </div>
      <div className="toast" id="toast">
        <span>✓</span>
        <b></b>
      </div>
    </>
  );
}
