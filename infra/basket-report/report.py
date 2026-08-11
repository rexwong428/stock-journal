import os, re, warnings
from datetime import datetime
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import mplfinance as mpf
import numpy as np
import pandas as pd
import adapter  # Polygon-backed data (was: import yfinance as yf)
from dateutil.relativedelta import relativedelta
from matplotlib.backends.backend_pdf import PdfPages
from matplotlib.lines import Line2D          # ← 新增
from matplotlib.patches import Patch         # ← 新增

warnings.filterwarnings("ignore")
plt.rcParams.update({'font.sans-serif': ['DejaVu Sans', 'Arial', 'sans-serif'], 'axes.unicode_minus': False})

_raw_matrix = {
    "green": [
        "o>c>10>21>50", "o>c>50>10>21", "o>21>c>10>50", "o>c>10>50>21",
        "o>c>50>21>10", "o>21>c>50>10", "o>c>21>10>50", "o>10>c>21>50",
        "o>c>21>50>10", "o>10>c>50>21", "c>o>10>21>50", "c>o>50>10>21",
        "c>21>o>10>50", "c>21>50>o>10", "c>o>10>50>21", "c>o>50>21>10",
        "c>21>o>50>10", "c>21>50>10>o", "c>o>21>10>50", "c>10>o>21>50",
        "c>21>10>o>50", "c>50>o>10>21", "c>o>21>50>10", "c>10>o>50>21",
        "c>21>10>50>o", "c>50>o>21>10", "c>10>21>o>50", "c>10>50>o>21",
        "c>10>21>50>o", "c>50>10>o>21", "c>10>50>21>o", "c>50>10>21>o",
        "c>50>21>o>10", "c>50>21>10>o", "10>o>c>21>50", "10>o>c>50>21",
        "10>c>o>21>50", "10>c>o>50>21", "10>c>21>o>50", "10>c>50>o>21",
        "10>c>21>50>o", "10>c>50>21>o", "21>o>c>10>50", "21>10>o>c>50",
        "21>o>c>50>10", "21>c>o>10>50", "21>c>o>50>10", "21>c>10>o>50",
        "21>c>50>o>10", "21>c>10>50>o", "21>c>50>10>o"
    ],
    "lime": [
        "o>21>10>c>50", "o>10>21>c>50", "10>21>o>c>50", "10>o>21>c>50",
        "10>21>c>o>50", "10>21>c>50>o", "21>o>10>c>50", "21>10>c>o>50",
        "21>10>c>50>o"
    ],
    "red": [
        "o>21>50>10>c", "o>21>10>50>c", "o>10>21>50>c", "o>10>50>21>c",
        "o>50>10>21>c", "o>50>21>10>c", "10>21>50>o>c", "10>o>50>21>c",
        "10>21>o>50>c", "10>21>50>c>o", "10>o>21>50>c", "10>50>o>21>c",
        "10>50>21>o>c", "10>50>21>c>o", "21>10>50>o>c", "21>o>50>10>c",
        "21>10>o>50>c", "21>10>50>c>o", "21>o>10>50>c", "21>50>o>10>c",
        "21>50>10>o>c", "21>50>10>c>o", "50>10>21>o>c", "50>o>21>10>c",
        "50>10>o>21>c", "50>10>21>c>o", "50>o>10>21>c", "50>21>o>10>c",
        "50>21>10>o>c", "50>21>10>c>o"
    ],
    "white": [
        "o>10>50>c>21", "10>50>c>21>o", "10>50>o>c>21", "10>50>c>o>21",
        "21>50>o>c>10", "21>50>c>o>10", "21>50>c>10>o", "50>o>c>10>21",
        "50>10>o>c>21", "50>o>c>21>10", "50>c>o>10>21", "50>10>c>o>21",
        "50>21>o>c>10", "50>c>o>21>10", "50>10>c>21>o", "50>c>10>o>21",
        "50>c>21>o>10", "50>c>10>21>o", "50>21>c>o>10", "50>c>21>10>o",
        "50>21>c>10>o"
    ],
    "yellow": [
        "o>21>50>c>10", "o>50>c>10>21", "o>50>c>21>10", "o>50>10>c>21",
        "o>50>21>c>10", "10>o>50>c>21", "21>o>50>c>10", "50>o>21>c>10",
        "50>o>10>c>21"
    ]
}
COLOR_MATRIX = {pattern: color for color, patterns in _raw_matrix.items() for pattern in patterns}
HEX_MAPPING = {"green": "green", "lime": "#B5E6A2", "red": "red", "grey": "grey", "white": "white", "yellow": "yellow"}

baskets = {
    "1. 3D PRNT": ['DDD','MTLS','PRLB','SSYS','VELO','XMTR'],
    "2. AI": ['ABSI', 'ADI', 'AI', 'ALAB', 'AMAT', 'ARM', 'ASML', 'AVGO', 'BBAI', 'CDNS', 'COHR', 'CRNC', 'EVLV', 'HIMX', 'INOD', 'KLAC', 'LITE', 'LRCX', 'LWLG', 'MPWR', 'MRVL', 'MU', 'NBIS', 'NOW', 'NVDA', 'PATH', 'PLTR', 'POET', 'ROBT', 'SAP', 'SHAZ', 'SMCI', 'SNDK', 'SNPS', 'SOLS', 'SOUN', 'TER', 'TSLA', 'TSM', 'TXN', 'VERI', 'WYFI'],
    "3. ARKK": ['ACHR', 'AMD', 'AMZN', 'AVGO', 'BABA', 'BEAM', 'BIDU', 'BLSH', 'BMNR', 'BWXT', 'CERS', 'COIN', 'CRCL', 'CRSP', 'CRWV', 'DE', 'GOOG', 'HOOD', 'ILMN', 'KTOS', 'META', 'NTLA', 'NTRA', 'NVDA', 'PACB', 'PLTR', 'RBLX', 'ROKU', 'RXRX', 'SHOP', 'SOFI', 'TEM', 'TER', 'TSLA', 'TSM', 'TWST', 'TXG', 'VCYT', 'WGS'],
    "4. AUTO DRIVE": ['ACHR', 'AEVA', 'AUR', 'DRIV', 'EH', 'HSAI', 'INVZ', 'JOBY', 'LIDR', 'LYFT', 'MBLY', 'MVIS', 'OUST', 'PONY', 'TSLA', 'UBER'],
    "5. BATTERIES": ['FLNC', 'TE', 'ENVX', 'EOSE', 'QS', 'SLDP', 'SES', 'MVST', 'ULBI', 'AMPX', 'CBAT'],
    "6. CANNABIS": ['MSOS', 'IIPR', 'CRON', 'SNDL', 'GRWG', 'CGC', 'HITI', 'OGI', 'TLRY', 'ACB', 'VFF'],
    "7. CHINA": ['ATAT', 'BABA', 'BEKE', 'BIDU', 'BILI', 'BZ', 'CHA', 'DQ', 'EDU', 'EH', 'FINV', 'GDS', 'HSAI', 'HTHT', 'IQ', 'JD', 'KC', 'LI', 'LU', 'NIO', 'PDD', 'PONY', 'QFIN', 'RLX', 'TAL', 'TME', 'TUYA', 'VIPS', 'VNET', 'WB', 'XPEV', 'YMM', 'YUMC', 'ZTO'],
    "8. CHINA EV": ['LI', 'NIU', 'XPEV', 'NIO'],
    "9. COMMUNICATION EQUIPMENT": ['AAOI', 'ASTS', 'BDC', 'CIEN', 'CSCO', 'DGII', 'ERIC', 'GILT', 'GSAT', 'HPE', 'LITE', 'MSI', 'MXL', 'NOK', 'ONDS', 'SITM', 'UI', 'VIAV', 'VISN', 'VSAT', 'ZBRA'],
    "10. CRM": ['BLKB', 'CRM', 'FRSH', 'HUBS', 'NICE', 'PEGA', 'RNG', 'VEEV'],
    "11. CRYPTO MINING": ['BMNR', 'BTBT', 'BTDR', 'CAN', 'CIFR', 'CLSK', 'CORZ', 'HIVE', 'HUT', 'IREN', 'KEEL', 'MARA', 'RIOT', 'WULF'],
    "12. CRYPTO NON MINING": ['BBBY', 'BKKT', 'COIN', 'CRCL', 'FIGR', 'GEMI', 'MSTR', 'PURR'],
    "13. CYBER SECURITY": ['ATEN', 'BB', 'CHKP', 'CLBT', 'CRWD', 'DDOG', 'FFIV', 'FTNT', 'NET', 'OKTA', 'PANW', 'PLTR', 'QLYS', 'RBRK', 'RPD', 'S', 'TENB', 'VRNS', 'ZS'],
    "14. DATA CENTERS": ['AAOI', 'AAON', 'ALAB', 'ALLT', 'APLD', 'CLS', 'COHR', 'CRDO', 'CRWV', 'DELL', 'DLR', 'ETN', 'FN', 'GDS', 'GLW', 'HIMX', 'HPE', 'IESC', 'KEYS', 'LII', 'LITE', 'LWLG', 'MOD', 'MRVL', 'NBIS', 'PENG', 'POET', 'RBBN', 'SHAZ', 'SMCI', 'SMTC', 'SNDK', 'TLN', 'TSSI', 'VNET', 'VRT', 'WYFI'],
    "15. DATA STORAGE": ['SNDK', 'MU', 'WDC', 'STX', 'NTAP', 'P'],
    "16. DRONES": ['ACHR', 'AVAV', 'DPRO', 'EH', 'ESLT', 'GD', 'JOBY', 'KTOS', 'LHX', 'LMT', 'NOC', 'ONDS', 'PRZO', 'RCAT', 'RDW', 'TXT', 'UMAC', 'ZENA'],
    "17. EDGE CLOUD": ['AKAM', 'ANET', 'DDOG', 'DELL', 'EQIX', 'FFIV', 'FSLY', 'HPE', 'LUMN', 'NBIS', 'NET', 'ZS'],
    "18. ELECTRIFICATION": ['AEHR', 'AEP', 'AIRJ', 'AME', 'AMPX', 'AMSC', 'ARRY', 'ATKR', 'AYI', 'BDC', 'BLDP', 'CEG', 'DUK', 'ELVA', 'ENS', 'ENVX', 'EOSE', 'ETN', 'FLNC', 'FPS', 'GEV', 'GNRC', 'HUBB', 'MOD', 'NEE', 'NKLR', 'NNE', 'NRGV', 'NVT', 'NVTS', 'ON', 'POET', 'POWL', 'QS', 'ROK', 'RRX', 'SEDG', 'SEI', 'SES', 'SLDP', 'SMR', 'SO', 'SRE', 'TE', 'TLN', 'VICR', 'VST'],
    "19. EV": ['AEHR', 'BLNK', 'EVGO', 'LI', 'MGA', 'NIO', 'NIU', 'OSK', 'QS', 'RIVN', 'SES', 'TSLA', 'XPEV'],
    "20. FINTECH": ['ADP', 'AFRM', 'AX', 'AXP', 'CHYM', 'CPAY', 'DAVE', 'EVTC', 'FIS', 'FOUR', 'GPN', 'HOOD', 'INTU', 'KLAR', 'LC', 'MA', 'NU', 'OPRT', 'PAGS', 'PYPL', 'QTWO', 'SEZL', 'SOFI', 'STNE', 'TOST', 'TREE', 'UPST', 'V', 'VIRT', 'WEX', 'WU', 'XP', 'XYZ'],
    "21. FUEL CELL": ['BLDP', 'PLUG', 'BE', 'HYDR', 'FCEL'],
    "22. GAMBLING": ['BYD', 'CZR', 'DKNG', 'FLUT', 'LVS', 'MCRI', 'MGM', 'MLCO', 'PENN', 'RRR', 'RSI', 'SGHC', 'WYNN'],
    "23. GAMBLING ONLINE": ['RSI', 'SGHC', 'DKNG', 'FLUT'],
    "24. INTERNET B2C": ['AMZN', 'DASH', 'FIG', 'FVRR', 'GOOGL', 'META', 'MTCH', 'NEGG', 'OPRA', 'PINS', 'PPLI', 'RDDT', 'SNAP', 'SPOT', 'YELP'],
    "25. KOREA": ['CPNG', 'DDI', 'EWY', 'GITS', 'GRVY', 'KB', 'KT', 'LPL', 'MX', 'SHG', 'SKM', 'WF'],
    "26. LIDAR": ['LIDR', 'OUST', 'MBLY', 'AEVA', 'HSAI', 'INVZ'],
    "27. MAG7": ['GOOG', 'AMZN', 'AAPL', 'META', 'TSLA', 'NVDA', 'MSFT'],
    "28. MEME": ['AMC', 'APLD', 'BBAI', 'BYND', 'CAR', 'CIFR', 'CLSK', 'CRML', 'DNUT', 'DVLT', 'DXYZ', 'FLWS', 'GME', 'GPRO', 'IREN', 'LEU', 'NVTS', 'OKLO', 'OPEN', 'QBTS', 'QS', 'QUBT', 'RXRX', 'SOUN', 'USAR'],
    "29. NVIDIA VC": ['APLD', 'ARM', 'HIMX', 'MRVL', 'NBIS', 'NOK', 'NVDA', 'RXRX'],
    "30. OPTICAL" : ['AAOI', 'ANET', 'AXTI', 'CIEN', 'COHR', 'CSCO', 'FN', 'GLW', 'IPGP', 'LASR', 'LITE', 'LRCX', 'LWLG', 'ON', 'PLAB', 'PPG', 'SHW', 'TTMI', 'VIAV'],
    "31. PAYMENT PROCESSING": ['AFRM', 'AXP', 'CPAY', 'EVTC', 'FIS', 'FOUR', 'GPN', 'KLAR', 'MA', 'PAGS', 'PYPL', 'QTWO', 'SEZL', 'STNE', 'TOST', 'V', 'WEX', 'WU', 'XYZ'],
    "32. QQQE": ['AAPL', 'ABNB', 'ADBE', 'ADI', 'ADP', 'ADSK', 'AEP', 'AMAT', 'AMD', 'AMGN', 'AMZN', 'ARM', 'ASML', 'AVGO', 'BIIB', 'BKNG', 'BKR', 'CCEP', 'CDNS', 'CDW', 'CEG', 'CHTR', 'CMCSA', 'COST', 'CPRT', 'CRWD', 'CSCO', 'CSGP', 'CSX', 'CTAS', 'CTSH', 'DASH', 'DDOG', 'DLTR', 'DXCM', 'EA', 'EXC', 'FANG', 'FAST', 'FTNT', 'GEHC', 'GFS', 'GILD', 'GOOG', 'GOOGL', 'HON', 'IDXX', 'ILMN', 'INTC', 'INTU', 'ISRG', 'KDP', 'KHC', 'KLAC', 'LIN', 'LRCX', 'LULU', 'MAR', 'MCHP', 'PYPL', 'QCOM', 'REGN', 'ROP', 'ROST', 'SBUX', 'SMCI', 'SNPS', 'TEAM', 'TMUS', 'TSLA', 'TTD', 'TTWO', 'TXN', 'VRSK', 'VRTX', 'WBD', 'WDAY', 'XEL', 'ZS', 'PYPL', 'QCOM', 'REGN', 'ROP', 'ROST', 'SBUX', 'SMCI', 'SNPS', 'TEAM', 'TMUS', 'TSLA', 'TTD', 'TTWO', 'TXN', 'VRSK', 'VRTX', 'WBD', 'WDAY', 'XEL', 'ZS', 'AZN'],
    "33. QUANTUM COMPUTING": ['ARQQ', 'BTQ', 'INFQ', 'IONQ', 'QBTS', 'QMCO', 'QTUM', 'QUBT', 'RGTI', 'XNDU'],
    "34. RESTAURANTS": ['ARCO', 'BH', 'BROS', 'CAVA', 'CMG', 'CNNE', 'DIN', 'DRI', 'EAT', 'MCD', 'QSR', 'SG', 'SHAK', 'YUM', 'YUMC', 'BJRI', 'BLMN', 'BRCB', 'CAKE', 'CBRL', 'CHA', 'DPZ', 'FWRG', 'JACK', 'KRUS', 'LOCO', 'NATH', 'NDLS', 'PLAY', 'PTLO', 'PZZA', 'RAVE', 'SBUX', 'STKS', 'TXRH', 'WEN', 'WING'],
    "35. ROBOTICS": ['ADSK', 'AMBA', 'ARBE', 'AVAV', 'CDNS', 'CGNX', 'CRNC', 'DE', 'EMR', 'HLX', 'HSAI', 'IPGP', 'ISRG', 'JOBY', 'MBLY', 'NDSN', 'NOVT', 'NVDA', 'PRCT', 'PTC', 'ROK', 'RR', 'SERV', 'SYM', 'TER', 'TRMB', 'TSLA', 'ZBRA'],
    "36. SEMICONDUCTORS": ['ADI', 'AEHR', 'AMAT', 'AMD', 'AMKR', 'ARM', 'ASML', 'AVGO', 'CDNS', 'ENTG', 'FORM', 'HIMX', 'INTC', 'KLAC', 'KLIC', 'LRCX', 'MCHP', 'MKSI', 'MPWR', 'MRAM', 'MRVL', 'MU', 'MXL', 'NVDA', 'NVMI', 'NVTS', 'NXPI', 'OLED', 'ON', 'QCOM', 'QRVO', 'SITM', 'SMCI', 'SNPS', 'STM', 'SWKS', 'TER', 'TSM', 'TXN'],
    "37. SEMIS AI": ['AMAT', 'AMD', 'ARM', 'ASML', 'AVGO', 'CDNS', 'INTC', 'KLAC', 'LRCX', 'MRVL', 'MU', 'NVDA', 'SITM', 'SMCI', 'SNPS', 'TER', 'TSM'],
    "38. SEMIS NON AI": ['ADI', 'AEHR', 'AEIS', 'FORM', 'MCHP', 'MPWR', 'MRAM', 'NXPI', 'OLED', 'ON', 'QCOM', 'QRVO', 'STM', 'SWKS', 'TSEM', 'TXN'],
    "39. SEMIS POWER": ['AOSL', 'DIOD', 'MCHP', 'MPWR', 'NVTS', 'NXPI', 'ON', 'STM', 'SWKS', 'TXN', 'VICR', 'WOLF'],
    "40. SOFTWARE": ['ASAN', 'BILL', 'BL', 'CLBT', 'CRWD', 'DDOG', 'DOCN', 'ESTC', 'FIG', 'FROG', 'FRSH', 'GTLB', 'HUBS', 'IGV', 'IOT', 'KVYO', 'MDB', 'MGNI', 'MNDY', 'NET', 'NOW', 'NTNX', 'ORCL', 'PATH', 'PEGA', 'PL', 'PLTR', 'RBRK', 'RNG', 'S', 'SE', 'SHOP', 'SNOW', 'TEAM', 'TWLO', 'U', 'WDAY', 'WIX', 'ZM', 'ZS'],
    "41. SPACE": ['ARKX', 'ASTS', 'AVAV', 'BKSY', 'FLY', 'GSAT', 'HON', 'IRDM', 'KRMN', 'LUNR', 'MDA', 'PL', 'RDW', 'RKLB', 'SATL', 'SATS', 'SIDU', 'SPCE', 'VOYG'],
    "42. STARGATE": ['ORCL', 'MRAM', 'NVDA', 'ARM', 'MSFT'],
    "43. ALUMINUM": ['CENX', 'AA', 'CSTM', 'KALU'],
    "44. ARGENTINA": ['BBAR', 'SUPV', 'BMA', 'GGAL', 'IRS', 'TEO', 'EDN', 'LOMA', 'CEPU', 'CRESY', 'YPF', 'TGS', 'PAM'],
    "45. BRAZIL": ['SUZ', 'MELI', 'ITUB', 'ABEV', 'BSBR', 'PAGS', 'BBD', 'VALE', 'INTR', 'TIMB', 'CIG', 'SBS', 'VIV', 'GGB', 'XP', 'SID', 'UGP', 'PBR', 'CSAN'],
    "46. COAL": ['BTU', 'NC', 'NRP', 'ARLP', 'HNRG'],
    "47. COAL COKING": ['HCC', 'AMR', 'SXC', 'AREC', 'METC'],
    "48. ENERGY SHIPPING": ['INSW', 'TRMD', 'LPG', 'ECO', 'ASC', 'STNG', 'TNK', 'FRO', 'NVGS', 'TEN', 'FLNG', 'DHT', 'NAT'],
    "49. FERTILIZERS": ['SQM', 'NTR', 'MOS', 'SMG', 'CF', 'CTVA', 'FMC'],
    "50. LITHIUM": ['ALB', 'SQM', 'LIT', 'SLI', 'ATLX', 'LAC'],
    "51. LNG": ['SRE', 'EE', 'WMB', 'LNG', 'KMI', 'FLNG', 'CQP', 'OKE', 'GLNG', 'E', 'NEXT', 'VG'],
    "52. MINERS": ['AEM', 'AG', 'AGI', 'BTG', 'CDE', 'EGO', 'EQX', 'EXK', 'FNV', 'GFI', 'HL', 'HMY', 'HYMC', 'IAG', 'KGC', 'NEM', 'ORLA', 'PAAS', 'RGLD', 'SSRM', 'SVM', 'WPM'],
    "53. OIL AND GAS DOWNSTREAM": ['CSAN', 'CVI', 'DINO', 'DK', 'IEP', 'PARR', 'PBF', 'PSX', 'VLO'],
    "54. OIL AND GAS DRILLING": ['BORR', 'HP', 'NBR', 'NE', 'PDS', 'PTEN', 'RIG', 'SDRL', 'VAL'],
    "55. OIL AND GAS EQUIPMENT AND SERVICES": ['ACDC', 'AESI', 'AROC', 'BKR', 'CLB', 'FTI', 'HAL', 'HLX', 'INVX', 'KGS', 'LBRT', 'NOV', 'OII', 'RES', 'SEI', 'SLB', 'TDW', 'TS', 'USAC', 'VAL', 'VTOL', 'WFRD', 'WHD', 'WTTR', 'XPRO'],
    "56. OIL AND GAS MIDSTREAM": ['AM', 'CQP', 'DKL', 'DTM', 'ENB', 'EPD', 'ET', 'FRO', 'GEL', 'GLNG', 'HESM', 'INSW', 'KMI', 'KNTK', 'LNG', 'MPLX', 'OKE', 'PAA', 'PAGP', 'PBA', 'STNG', 'TRGP', 'TRMD', 'TRP', 'VNOM', 'WES', 'WMB'],
    "57  OIL AND GAS UPSTREAM": ['MPC', 'PSX', 'DK', 'EOG', 'VLO', 'TPL', 'DINO', 'FANG', 'CVX', 'CNX', 'MGY', 'PBF', 'PR', 'CRK', 'COP', 'OVV', 'AR', 'OXY', 'EQT', 'DVN', 'MUR', 'XOM', 'RRC', 'CHRD', 'APA', 'MTDR', 'CVI', 'CVE', 'SM', 'NOG', 'KOS'],
    "58. RARE EARTH": ['CRML', 'METC', 'MOS', 'MP', 'NB', 'PPTA', 'TMC', 'UAMY', 'USAR'],
    "59. SOLAR": ['RNW', 'FSLR', 'SHLS', 'ENPH', 'SEDG', 'CWEN', 'RUN', 'CSIQ', 'NXT', 'ARRY', 'HASI', 'JKS', 'DQ'],
    "60  STEEL": ['ASTL', 'CMC', 'GGB', 'HCC', 'MSB', 'MT', 'MTUS', 'NUE', 'NWPX', 'PKX', 'RIO', 'RS', 'SID', 'STLD', 'VALE', 'WS'],
    "61. URANIUM AND NUCLEAR": ['AMTM', 'ASPI', 'BWXT', 'CCJ', 'CEG', 'DNN', 'GEV', 'LEU', 'MIR', 'NNE', 'NXE', 'OKLO', 'SMR', 'SOLS', 'UEC', 'URG', 'UROY', 'UUUU', 'VST'],
    "62. AGRIBUSINESS": ['ADM', 'AGCO', 'BCPC', 'BG', 'CF', 'CNH', 'CTVA', 'DAR', 'DE', 'ELAN', 'FMC', 'ICL', 'MOS', 'NTR', 'PPC', 'TSN', 'TTC', 'ZTS'],
    "63. CHEMICALS": ['ALB', 'ALTO', 'APD', 'ASH', 'ASIX', 'ASPI', 'AVNT', 'AXTA', 'BAK', 'BCPC', 'CBT', 'CC', 'CE', 'CLMT', 'DD', 'DOW', 'ECL', 'ECVT', 'EMN', 'ESI', 'FUL', 'GEVO', 'GPRE', 'HUN', 'HWKN', 'IFF', 'IOSP', 'KOP', 'KRO', 'KWR', 'LIN', 'LWLG', 'LXU', 'LYB', 'MATV', 'MEOH', 'MTX', 'NEU', 'NGVT', 'ODC', 'OLN', 'PPG', 'PRM', 'REX', 'RPM', 'RYAM', 'SCL', 'SHW', 'SOLS', 'SQM', 'SSL', 'SXT', 'TROX', 'VHI', 'WDFC', 'WLK', 'WLKP'],
    "64. EUROPE": ['EDEN', 'EFNL', 'EIRL', 'ENOR', 'EPOL', 'EWD', 'EWG', 'EWI', 'EWK', 'EWL', 'EWN', 'EWO', 'EWP', 'EWQ', 'EWU', 'IEUR', 'IEV'],
    "65. GOVERNMENT CONTRACTORS": ['CACI', 'GD', 'HII', 'LDOS', 'LHX', 'LMT', 'MMS', 'NOC', 'PLTR', 'PSN', 'SAIC', 'TTEK', 'TYL'],
    "66. INDUSTRIAL DISTRIBUTION": ['AIT', 'BXC', 'CNM', 'DNOW', 'DSGR', 'DXPE', 'EVI', 'FAST', 'FERG', 'GIC', 'GWW', 'MSM', 'POOL', 'REZI', 'SITE', 'TITN', 'TRNS', 'WCC', 'WSO'],
    "67. INT FREIGHT AND LOGISTICS": ['FWRD', 'HUBG', 'PBI', 'UPS', 'CHRW', 'JBHT', 'EXPD', 'ZTO', 'FDX'],
    "68. MARINE SHIPPING": ['BWLP', 'HAFN', 'HTCO', 'KEX', 'MATX', 'SBLK', 'TDW', 'ZIM'],
    "69. RAILROAD": ['CNI', 'CP', 'CSX', 'FSTR', 'GBX', 'NSC', 'RAIL', 'TRN', 'UNP', 'WAB'],
    "70. SPECIALTY RETAIL": ['ARHS', 'ARKO', 'ASO', 'BBW', 'BBWI', 'BBY', 'BJ', 'BNED', 'BOBS', 'BWMX', 'CASY', 'COST', 'DG', 'DKS', 'DLTR', 'EVGO', 'EYE', 'FIVE', 'GME', 'HZO', 'MNSO', 'MUSA', 'OLLI', 'PSMT', 'RH', 'SBH', 'SVV', 'TBBB', 'TGT', 'TSCO', 'ULTA', 'WINA', 'WMT', 'WOOF', 'WSM'],
    "71. AIRLINES US": ['AAL', 'ALK', 'DAL', 'JBLU', 'LUV', 'SKYW', 'UAL', 'ULCC'],
    "72. CAR DEALERS": ['ABG', 'ACVA', 'AN', 'CARS', 'CPRT', 'CVNA', 'GPI', 'KMX', 'LAD', 'PAG', 'SAH'],
    "73. CRUISE": ['LIND', 'VIK', 'RCL', 'CCL', 'NCLH'],
    "74. DEPARTMENT STORES": ['ROST', 'KSS', 'TJX', 'M', 'BURL', 'DDS'],
    "75. ENGINEERING & CONSTRUCTION": ['ACA', 'ACM', 'AGX', 'APG', 'BLD', 'CDLR', 'DY', 'ECG', 'EME', 'EXPO', 'FER', 'FIX', 'FLR', 'GVA', 'IESC', 'J', 'KBR', 'LGN', 'MTZ', 'MYRG', 'PRIM', 'PWR', 'ROAD', 'STN', 'STRL', 'TPC', 'TTEK', 'WLDN'],
    "76. HOMEBUILDING": ['ALLE', 'AOS', 'BLD', 'BLDR', 'BZH', 'CARR', 'CCS', 'CSL', 'CVCO', 'DFH', 'DHI', 'FND', 'GRBK', 'HD', 'HOV', 'IBP', 'JCI', 'KBH', 'LEN', 'LGIH', 'LII', 'LOW', 'MAS', 'MHO', 'MTH', 'NVR', 'OC', 'PHM', 'SKY', 'TOL', 'TT', 'WMS', 'WSM'],
    "77. INSURANCE BROKERS": ['TWFG', 'AJG', 'BWIN', 'BRO', 'WTW', 'CRVL', 'ERIE', 'AON', 'SLQT', 'GSHD'],
    "78. REGIONAL BANK": ['ABCB', 'ASB', 'AX', 'BANC', 'BKU', 'BOH', 'BOKF', 'BPOP', 'CATY', 'CBSH', 'CFG', 'CFR', 'COLB', 'CUBI', 'CVBF', 'EWBC', 'FBP', 'FFIN', 'FHB', 'FHN', 'FIBK', 'FNB', 'FULT', 'GBCI', 'HBAN', 'HOMB', 'HWC', 'INDB', 'MTB', 'ONB', 'OZK', 'PB', 'PFS', 'PNFP', 'RF', 'SSB', 'TBBK', 'TCBI', 'TFC', 'UBSI', 'UMBF', 'VLY', 'WAL', 'WBS', 'WTFC', 'ZION'],
    "79. REIT-SPECIALTY": ['AMT', 'CCI', 'DLR', 'EPR', 'EQIX', 'FPI', 'FRMI', 'GLPI', 'IRM', 'LAMR', 'LAND', 'OUT', 'RYN', 'SBAC', 'UNIT', 'WY'],
    "80. AI DRUG DEVELOPMENT": ['ABSI', 'SLP', 'SDGR', 'RXRX', 'CERT'],
    "81. GENOMICS": ['A', 'ALLO', 'ALNY', 'ARWR', 'BEAM', 'BMRN', 'BNTX', 'CDNA', 'CRBU', 'CRSP', 'DTIL', 'EDIT', 'FLGT', 'GILD', 'ILMN', 'LEGN', 'MRNA', 'MYGN', 'NTLA', 'NTRA', 'QGEN', 'QURE', 'RARE', 'REGN', 'RGNX', 'SANA', 'SRPT', 'TECH', 'TEM', 'TXG', 'VCYT', 'VIR', 'VRTX'],
    "82. GLP1": ['ALT', 'AMGN', 'GPCR', 'HNGE', 'LLY', 'NVO', 'OMDA', 'OZEM', 'SRRK', 'VKTX', 'WVE'],
    "83. PSYCHEDELICS": ['ATAI', 'CMPS', 'DFTX', 'DRUG', 'GHRS', 'PSIL'],
    "84. TELEHEALTH": ['DOCS', 'CVS', 'GDRX', 'TDOC', 'AMWL', 'HIMS', 'LFMD'],
    "85. VACCINE": ['MRNA', 'NVAX', 'PFE', 'BNTX'],
    "86. HEALTH INSURANCE": ['ALHC', 'CI', 'CNC', 'CVS', 'ELV', 'HUM', 'MOH', 'OSCR', 'UNH']
}

today = datetime.now()
today_str, buffer_start, plot_start = today.strftime('%Y-%m-%d'), (today - relativedelta(months=18)).strftime('%Y-%m-%d'), (today - relativedelta(months=6)).strftime('%Y-%m-%d')
output_dir, output_pdf = os.environ.get("OUTPUT_DIR", "Basket_Charts"), os.environ.get("OUTPUT_PDF", "Basket_Report.pdf")
os.makedirs(output_dir, exist_ok=True)
custom_style = mpf.make_mpf_style(base_mpf_style='nightclouds', gridcolor='#404040', gridstyle='-')

# 提取所有唯一股票
all_stocks = list(set([s for b in baskets.values() for s in b]))
all_df = adapter.download(all_stocks, start=buffer_start)
if not isinstance(all_df.columns, pd.MultiIndex): all_df.columns = pd.MultiIndex.from_product([['Close'], all_stocks])
close_prices = all_df['Close'].ffill().bfill()

# 在計算完 all_df 後，直接從數據中獲取最新的交易日期
# 確保 all_df 是已經下載完畢的 DataFrame
latest_date = all_df.index[-1].strftime('%Y-%m-%d')
today_str = latest_date  # 統一將此變量更新為最新的交易日
print(f"LATEST_DATE={today_str}", flush=True)

def get_market_stats():
    # 當日變化
    daily_pct = all_df['Close'].pct_change().iloc[-1]
    # 季度變化 (假設 63 個交易日)
    quarter_pct = (all_df['Close'].iloc[-1] / all_df['Close'].shift(63).iloc[-1]) - 1
    
    return [
        (daily_pct >= 0.04).sum(),
        (daily_pct <= -0.04).sum(),
        (quarter_pct >= 0.25).sum(),
        (quarter_pct <= -0.25).sum()
    ]

market_stats = get_market_stats()

print("🚀 【第一階段】下載板塊數據與指標核心計算...")
rendered_plots_data, summary_data, summary_colors, prev_summary_data = [], [], [], []
sorted_keys = sorted(baskets.keys(), key=lambda x: int(re.match(r'^\d+', x).group()))

for name in sorted_keys:
    try:
        df = adapter.download(baskets[name], start=buffer_start)
        if df.empty: continue
        if not isinstance(df.columns, pd.MultiIndex): df.columns = pd.MultiIndex.from_product([['Close'], baskets[name]])
        
        px = {col: df[col].ffill().bfill() for col in ['Open', 'High', 'Low', 'Close']}
        daily_diff = px['Close'].pct_change()
        adv, dec = (daily_diff > 0).sum(axis=1), (daily_diff < 0).sum(axis=1)
        tot = adv + dec
        
        mcc_in = np.where(tot > 0, (adv - dec) / tot, 0) * 1000
        ad_sum = (pd.Series(mcc_in, index=df.index).ewm(span=19, adjust=False).mean() - pd.Series(mcc_in, index=df.index).ewm(span=39, adjust=False).mean()).cumsum()
        ad_sma4, ad_ema21 = ad_sum.rolling(4).mean(), ad_sum.ewm(span=21, adjust=False).mean()

        pct = {c: (px[c] / px['Close'].shift(1) - 1).replace([np.inf, -np.inf], np.nan).mean(axis=1).fillna(0) for c in ['Open', 'High', 'Low']}
        pct['Close'] = daily_diff.replace([np.inf, -np.inf], np.nan).mean(axis=1).fillna(0)

        ohlc = pd.DataFrame(index=df.index)
        ohlc['Close'] = (1 + pct['Close']).cumprod() * 100
        prev_cum = ohlc['Close'].shift(1).fillna(100)
        for c in ['Open', 'High', 'Low']: ohlc[c] = prev_cum * (1 + pct[c])
        ohlc['High'], ohlc['Low'] = ohlc[['High', 'Open', 'Close']].max(axis=1), ohlc[['Low', 'Open', 'Close']].min(axis=1)

        ma = {'10': ohlc['Close'].rolling(10).mean(), '21': ohlc['Close'].ewm(span=21, adjust=False).mean(), '50': ohlc['Close'].rolling(50).mean(), '200': ohlc['Close'].rolling(200).mean()}
        bb_sma, bb_std = ohlc['Close'].rolling(20).mean(), ohlc['Close'].rolling(20).std()
        ti65 = ohlc['Close'] / ohlc['Close'].rolling(65).mean()
        
        matrix_df = pd.DataFrame({'o': ohlc['Open'], 'c': ohlc['Close'], '10': ma['10'], '21': ma['21'], '50': ma['50']})
        patterns = [">".join(np.array(matrix_df.columns)[row]) for row in np.argsort(-matrix_df.values, axis=1)]
        base_colors = np.array([COLOR_MATRIX.get(p, "grey") for p in patterns], dtype=object)
        
        c_up, c_down = (ma['10'] > ma['10'].shift(1)) | (ma['21'] > ma['21'].shift(1)), (ma['10'] < ma['10'].shift(1)) | (ma['21'] < ma['21'].shift(1))
        final_colors = np.where(base_colors == "white", np.where(c_up, "green", "grey"), base_colors)
        final_colors = np.where(final_colors == "yellow", np.where(c_down, "red", "grey"), final_colors)
        final_colors[ma['10'].isna() | ma['21'].isna() | ma['50'].isna()] = "grey"
        ohlc['Color'] = [HEX_MAPPING.get(c.lower(), c) for c in final_colors]

        c_3d, c_2d, c_1d = ohlc['Color'].iloc[-3:].tolist()
        arrows = {k: "▲" if ohlc['Close'].iloc[-1] > v.iloc[-1] else "▼" for k, v in ma.items()}
        p_arrows = {k: "▲" if ohlc['Close'].iloc[-2] > v.iloc[-2] else "▼" for k, v in ma.items()}
        
        ad_c = "grey" if pd.isna(ad_sum.iloc[-1]) or pd.isna(ad_sma4.iloc[-1]) else ("green" if ad_sum.iloc[-1] >= ad_sma4.iloc[-1] else "red")
        p_ad_c = "grey" if pd.isna(ad_sum.iloc[-2]) or pd.isna(ad_sma4.iloc[-2]) else ("green" if ad_sum.iloc[-2] >= ad_sma4.iloc[-2] else "red")

        summary_data.append([name, "●", "●", "●", "★", arrows['10'], arrows['21'], arrows['50'], arrows['200']])
        summary_colors.append({"bc_3d": c_3d, "bc_2d": c_2d, "bc_1d": c_1d, "ad_bg": ad_c})
        prev_summary_data.append({"1D": c_2d, "A/D": p_ad_c, "10MA": p_arrows['10'], "21MA": p_arrows['21'], "50MA": p_arrows['50'], "200MA": p_arrows['200']})

        mask = ohlc.index >= plot_start
        rendered_plots_data.append({
            "name": name, "ohlc_p": ohlc[mask], "colors_p": ohlc['Color'][mask].tolist(),
            "sma10": ma['10'][mask], "ema21": ma['21'][mask], "sma50": ma['50'][mask], "sma200": ma['200'][mask],
            "bb_upper": bb_sma[mask] + 2*bb_std[mask], "bb_lower": bb_sma[mask] - 2*bb_std[mask],
            "ad_summation": ad_sum[mask], "ad_sma4": ad_sma4[mask], "ad_ema21": ad_ema21[mask],
            "ti65": ti65[mask]
        })
    except Exception as e: print(f" ⚠️ {name} 錯誤: {e}")

print("📊 【第二階段】分類 Breadth 統計與黃金交叉數據歸類...")
sector_ranges = {"Growth": (1, 42), "Commodities": (43, 61), "Defensive": (62, 70), "Interest Sensitive": (71, 79), "Healthcare": (80, 86)}
color_palette = {"Growth": "#FFF2CC", "Commodities": "#E2EEF9", "Defensive": "#FCE4E4", "Interest Sensitive": "#F7D6F7", "Healthcare": "#D9D9D9", "Total": "#FF9900"}
reclaimed_lost_data = {ma: {"reclaimed": [], "lost": []} for ma in ["10MA", "21MA", "50MA", "200MA"]}
basket_color_map = {}

def calc_metrics(idxs):
    if not idxs: return ["0%"] * 7
    counts = {k: 0 for k in ['3d', '2d', '1d', '10', '21', '50', '200']}
    for i in idxs:
        if summary_colors[i]["bc_3d"] in ["green", "#B5E6A2"]: counts['3d'] += 1
        if summary_colors[i]["bc_2d"] in ["green", "#B5E6A2"]: counts['2d'] += 1
        if summary_colors[i]["bc_1d"] in ["green", "#B5E6A2"]: counts['1d'] += 1
        for j, ma_key in enumerate(['10', '21', '50', '200']):
            if summary_data[i][5+j] == "▲": counts[ma_key] += 1
    return [f"{round((v/len(idxs))*100)}%" for v in counts.values()]

ordered_summary_rows, sector_colors_mapping = [], []
for sec, (start, end) in sector_ranges.items():
    sec_idxs = [i for i, r in enumerate(summary_data) if start <= int(re.match(r'^\d+', r[0]).group()) <= end]
    ordered_summary_rows.append([f"{sec} ({len(sec_idxs)})"] + calc_metrics(sec_idxs))
    sector_colors_mapping.append(color_palette[sec])
    for i in sec_idxs:
        s_name = re.sub(r'^\d+[\s\.]+', '', summary_data[i][0])
        basket_color_map[s_name] = color_palette[sec]
        for j, ma_key in enumerate(["10MA", "21MA", "50MA", "200MA"]):
            if prev_summary_data[i][ma_key] == "▼" and summary_data[i][5+j] == "▲": reclaimed_lost_data[ma_key]["reclaimed"].append(s_name)
            elif prev_summary_data[i][ma_key] == "▲" and summary_data[i][5+j] == "▼": reclaimed_lost_data[ma_key]["lost"].append(s_name)

ordered_summary_rows.append([f"Total ({len(summary_data)})"] + calc_metrics(list(range(len(summary_data)))))
sector_colors_mapping.append(color_palette["Total"])

# ============================================================================
# 圖例定義（新增區塊）— 只建一次，86 張圖共用
# 註：字型 DejaVu Sans / Arial 均無中文字符，label 必須用英文，否則出 □□□
# ============================================================================
try:
    _mc = custom_style['marketcolors']['candle']
    _CANDLE_UP, _CANDLE_DN = _mc['up'], _mc['down']
except Exception:
    _CANDLE_UP, _CANDLE_DN = 'white', '#0095FF'

PRICE_HANDLES = [
    Line2D([], [], color='purple',  lw=1.6,          label='SMA 10'),
    Line2D([], [], color='yellow',  lw=1.6,          label='EMA 21'),
    Line2D([], [], color='red',     lw=1.6,          label='SMA 50'),
    Line2D([], [], color='#0059FF', lw=1.6,          label='SMA 200'),
    Line2D([], [], color='orange',  lw=1.4, ls='--', label='Bollinger 20, 2σ'),
    # 想拎走 K 線顏色說明，刪走下面兩行即可
    Patch(facecolor=_CANDLE_UP, edgecolor='#888888', label='Candle up'),
    Patch(facecolor=_CANDLE_DN, edgecolor='#888888', label='Candle down'),
]

BARCODE_HANDLES = [
    Patch(facecolor='green',   edgecolor='none', label='Close above MA stack  (strong)'),
    Patch(facecolor='#B5E6A2', edgecolor='none', label='Below 10/21, above 50  (pullback)'),
    Patch(facecolor='red',     edgecolor='none', label='Close below 10/21/50  (weak)'),
    Patch(facecolor='grey',    edgecolor='none', label='Flat MAs / warm-up  (neutral)'),
]

AD_HANDLES = [
    Line2D([], [], color='white', lw=1.6,          label='A/D Summation (McClellan)'),
    Line2D([], [], color='red',   lw=1.6, ls='--', label='Signal SMA 4'),
    Line2D([], [], color='cyan',  lw=1.4, ls='--', label='Trend EMA 21'),
    Patch(facecolor='#082E08', edgecolor='#2A4A2A', label='Summation ≥ SMA 4  (bullish)'),
    Patch(facecolor='#310A0A', edgecolor='#4A2A2A', label='Summation < SMA 4  (bearish)'),
]

TI65_HANDLES = [
    Line2D([], [], color='white',   lw=1.6,          label='TI65 = Close / SMA 65'),
    Line2D([], [], color='#3DBB6E', lw=1.2, ls='--', label='1.05 strong'),
    Line2D([], [], color='#E8564D', lw=1.2, ls='--', label='0.95 weak'),
]

def _add_legend(ax, handles, loc, anchor, ncol, fontsize=7.5, title=None):
    leg = ax.legend(handles=handles, loc=loc, bbox_to_anchor=anchor, ncol=ncol,
                    fontsize=fontsize, framealpha=0.82, facecolor='#0A0A0A',
                    edgecolor='#3A3A3A', handlelength=1.7, handleheight=0.9,
                    handletextpad=0.55, columnspacing=1.1, borderpad=0.45,
                    labelspacing=0.35, title=title, title_fontsize=fontsize)
    for txt in leg.get_texts():
        txt.set_color('#D8D8D8')
    if leg.get_title().get_text():
        leg.get_title().set_color('#FFFFFF')
        leg.get_title().set_fontweight('bold')
    leg.set_zorder(30)
    return leg

def draw_base_subplots(fig, gs, item, is_pdf=False):
    ax_main = fig.add_subplot(gs[0])
    ax_col  = fig.add_subplot(gs[1], sharex=ax_main)
    ax_ti   = fig.add_subplot(gs[2], sharex=ax_main)
    ax_broad = fig.add_subplot(gs[3], sharex=ax_main)
    for sub_ax in [ax_main, ax_col, ax_ti, ax_broad]:
        sub_ax.set_facecolor('#111111')
        for spine in sub_ax.spines.values(): spine.set_color('#333333')
    ax_col.axis('off')
    ap = [
        mpf.make_addplot(item["sma10"], color='purple', width=0.8, alpha=0.6, ax=ax_main),
        mpf.make_addplot(item["ema21"], color='yellow', width=0.8, alpha=0.6, ax=ax_main),
        mpf.make_addplot(item["sma50"], color='red', width=0.8, alpha=0.6, ax=ax_main),
        mpf.make_addplot(item["sma200"], color="#0059FF", width=0.8, alpha=0.6, ax=ax_main),
        mpf.make_addplot(item["bb_upper"], color='orange', linestyle='--', width=1.0, alpha=0.4, ax=ax_main),
        mpf.make_addplot(item["bb_lower"], color='orange', linestyle='--', width=1.0, alpha=0.4, ax=ax_main),
        mpf.make_addplot(np.ones(len(item["ohlc_p"])), type='bar', color=item["colors_p"], width=0.8, alpha=0.8, ylim=(0,1), ax=ax_col),
        mpf.make_addplot(item["ti65"], color='white', width=1.5, ax=ax_ti),
        mpf.make_addplot(item["ad_summation"], color='white', width=1.5, ax=ax_broad),
        mpf.make_addplot(item["ad_sma4"], color='red', linestyle='--', width=1.5, ax=ax_broad),
        mpf.make_addplot(item["ad_ema21"], color='cyan', linestyle='--', width=1.2, alpha=0.5, ax=ax_broad)
    ]
    mpf.plot(item["ohlc_p"], type='candle', style=custom_style, ylabel='', ax=ax_main, addplot=ap, datetime_format='%Y-%m-%d', show_nontrading=False)
    # 修正：原本 PNG 會變成 "...Basket DailyChart"（少一個空格），PDF 則完全冇 "Chart"
    ax_main.set_title(f'{item["name"]} Basket Daily Chart' + (f'  ({today_str})' if is_pdf else ''),
                      color='white', fontsize=14, weight='bold', pad=10)
    for sub_ax in [ax_main, ax_ti, ax_broad]:
        sub_ax.tick_params(axis='y', colors='white', labelsize=8)
        sub_ax.grid(True, color='#252525', linestyle='-', linewidth=0.5, alpha=0.6)
    ax_main.tick_params(axis='x', bottom=False, labelbottom=False)
    ax_col.tick_params(axis='x', bottom=False, labelbottom=False)
    ax_ti.tick_params(axis='x', bottom=False, labelbottom=False)
    ax_main.text(0.015, 0.90, "Price Panel", color='#FFFFFF', alpha=0.65, fontsize=11, fontweight='bold', transform=ax_main.transAxes)

    # ---- 新增：Price Panel 圖例（左上）+ Momentum Barcode 色碼（左下）----
    fs = 6.5 if is_pdf else 7.5
    leg_ma = _add_legend(ax_main, PRICE_HANDLES, 'upper left', (0.012, 0.865), 4, fs)
    ax_main.add_artist(leg_ma)   # 必須：否則會被下一個 legend 取代
    _add_legend(ax_main, BARCODE_HANDLES, 'lower left', (0.012, 0.02), 2, fs,
                title='Momentum Barcode')

    ax_col_txt = fig.add_axes(ax_col.get_position(), frameon=False)
    ax_col_txt.axis('off')
    ax_col_txt.text(0.015, 0.65, "Momentum Barcode", color='#FFFFFF', alpha=0.65, fontsize=11, fontweight='bold', transform=ax_col_txt.transAxes)
    ax_broad.text(0.015, 0.90, "A/D Summation Trend Panel", color='#FFFFFF', alpha=0.65, fontsize=11, fontweight='bold', transform=ax_broad.transAxes)
    tick_pos, tick_labels, last_m = [], [], None
    for d_idx, date in enumerate(item["ohlc_p"].index):
        cur_m = date.strftime('%Y-%m')
        if cur_m != last_m:
            tick_pos.append(d_idx)
            tick_labels.append(date.strftime('%b %y').upper())
            last_m = cur_m
    ax_broad.set_xticks(tick_pos)
    ax_broad.set_xticklabels(tick_labels, fontsize=8, color='white')
    y_floor, y_roof = ax_broad.get_ylim()
    x_range = np.arange(len(item["ohlc_p"]))
    ax_broad.fill_between(x_range, y_floor, y_roof, where=(item["ad_summation"] >= item["ad_sma4"]).values, facecolor="#082E08", alpha=0.75, step='mid')
    ax_broad.fill_between(x_range, y_floor, y_roof, where=(item["ad_summation"] < item["ad_sma4"]).values, facecolor="#310A0A", alpha=0.75, step='mid')
    ax_broad.set_ylim(y_floor, y_roof)

    # ---- 新增：A/D Panel 圖例（左上，必須喺 fill_between 之後）----
    _add_legend(ax_broad, AD_HANDLES, 'upper left', (0.012, 0.865), 3, fs)

    # ---- TI65 (Trend Intensity)：指數收市 ÷ SMA65，>1.05 強勢 / <0.95 弱勢 ----
    # 先鎖 ylim 再畫閾值線／背景，免得 axhline 拉闊自動縮放範圍
    ax_ti.text(0.015, 0.80, "TI65 (Trend Intensity)", color='#FFFFFF', alpha=0.65, fontsize=11, fontweight='bold', transform=ax_ti.transAxes)
    ti_floor, ti_roof = ax_ti.get_ylim()
    ax_ti.axhline(1.05, color='#3DBB6E', linestyle='--', linewidth=0.9, alpha=0.85)
    ax_ti.axhline(0.95, color='#E8564D', linestyle='--', linewidth=0.9, alpha=0.85)
    ax_ti.fill_between(x_range, ti_floor, ti_roof, where=(item["ti65"] >= 1.05).values, facecolor="#082E08", alpha=0.75, step='mid')
    ax_ti.fill_between(x_range, ti_floor, ti_roof, where=(item["ti65"] <= 0.95).values, facecolor="#310A0A", alpha=0.75, step='mid')
    ax_ti.set_ylim(ti_floor, ti_roof)
    _add_legend(ax_ti, TI65_HANDLES, 'lower left', (0.012, 0.04), 3, fs)

print("📈 【第三階段】生成 30 個交易日的市場統計表格...")

# 1. 準備統計數據
stats_list = []
recent_dates = close_prices.index[-30:][::-1] 
all_pct = close_prices.pct_change()
daily_up = (all_pct >= 0.04).sum(axis=1)
daily_down = (all_pct <= -0.04).sum(axis=1)

# 計算 U20%/D20% 5D 原始數列
is_u20 = (close_prices.pct_change(4) >= 0.20).sum(axis=1)
is_d20 = (close_prices.pct_change(4) <= -0.20).sum(axis=1)

for d in recent_dates:
    idx_loc = close_prices.index.get_loc(d)
    
    # 基礎比例計算
    r5 = daily_up.iloc[idx_loc-4:idx_loc+1].sum() / daily_down.iloc[idx_loc-4:idx_loc+1].sum() if daily_down.iloc[idx_loc-4:idx_loc+1].sum() != 0 else 0
    r10 = daily_up.iloc[idx_loc-9:idx_loc+1].sum() / daily_down.iloc[idx_loc-9:idx_loc+1].sum() if daily_down.iloc[idx_loc-9:idx_loc+1].sum() != 0 else 0
    
    # 新增欄位：5日均值 (U20) 與 10日均值 (D20)
    u20_5d_mean = is_u20.iloc[idx_loc-4:idx_loc+1].mean()
    d20_10d_mean = is_d20.iloc[idx_loc-9:idx_loc+1].mean()
    
    q_pct = (close_prices.loc[d] / close_prices.shift(63).loc[d]) - 1
    
    stats_list.append([
        d.strftime('%Y-%m-%d'), daily_up.loc[d], daily_down.loc[d], 
        f"{r5:.2f}", f"{r10:.2f}", is_u20.loc[d], is_d20.loc[d], 
        f"{u20_5d_mean:.1f}", f"{d20_10d_mean:.1f}", 
        (q_pct >= 0.25).sum(), (q_pct <= -0.25).sum()
    ])

# 2. 繪製表格
fig_table4 = plt.figure(figsize=(12, 10), facecolor='#111111')
ax_t4 = fig_table4.add_axes([0.02, 0.05, 0.96, 0.9])
ax_t4.axis('off')

headers = ["Date", "U4%", "D4%", "5D R", "10D R", "U20% 5D", "D20% 5D", "U20-5D-R", "D20-10D-R", "U25% Q", "D25% Q"]
col_widths = [0.12, 0.07, 0.07, 0.07, 0.07, 0.09, 0.09, 0.09, 0.09, 0.08, 0.08]

table_stats = ax_t4.table(cellText=stats_list, colLabels=headers, colWidths=col_widths, loc='center', cellLoc='center')
table_stats.auto_set_font_size(False); table_stats.set_fontsize(7)

# 3. 樣式設定
for (r, c), cell in table_stats.get_celld().items():
    cell.set_edgecolor('#2a2a2a')
    cell.set_height(0.033)
    if r == 0:
        cell.set_facecolor('#222222'); cell.set_text_props(color='#cccccc', weight='bold')
    else:
        cell.set_facecolor('#151515')
        cell.set_text_props(color='#ffffff')
        if c == 0: cell.set_text_props(color='#aaaaaa')
        elif c in [3, 4]: # Ratio 顏色
            val = float(cell.get_text().get_text())
            cell.set_text_props(color='#00ff88' if val > 2 else ('#ff4444' if val < 0.5 else '#ffffff'), weight='bold')

fig_table4.savefig(f"{output_dir}/Market_Stats_Table_Slim.png", dpi=300, bbox_inches='tight')

print("🖼️  【第四階段】繪製三大量化矩陣表格 (Table I, II, III)...")
# ------------------ 5.1 Table I  ------------------
fig_table1 = plt.figure(figsize=(9, 3.5), facecolor='#111111')
fig_table1.text(0.5, 0.88, "I. BASKET MATRIX BREADTH SUMMARY", color='#FF7B72', fontsize=12, ha='center', weight='bold')
ax_t1 = fig_table1.add_axes([0.05, 0.05, 0.90, 0.75])
ax_t1.axis('off')
sec_headers = ["Basket", "-2", "-1", "Bull%", "10MA", "21MA", "50MA", "200MA"]
table_sec = ax_t1.table(cellText=ordered_summary_rows, colLabels=sec_headers, colWidths=[0.23] + [0.07]*7, loc='center', cellLoc='center')
table_sec.auto_set_font_size(False)
table_sec.set_fontsize(9)
for (r, c), cell in table_sec.get_celld().items():
    cell.set_edgecolor('#333333')
    cell.set_height(0.13)
    if r == 0:
        cell.set_text_props(color='#E0E0E0', weight='bold')
        cell.set_facecolor('#222222')
    else:
        cell.set_facecolor(sector_colors_mapping[r-1])
        is_total = (r == len(ordered_summary_rows))
        
        if c == 0: 
            cell.set_text_props(color='#000000', fontweight='bold', horizontalalignment='left')
        else:
            try:
                v = int(cell.get_text().get_text().replace('%',''))
                txt_color = '#0055D4' if v >= 70 else ('#CC0000' if v <= 35 else '#000000')
                cell.set_text_props(color=txt_color, fontweight='bold')
            except:
                cell.set_text_props(color='#000000', fontweight='bold' if is_total else 'normal')
                
fig_table1.savefig(f"{output_dir}/Sector_Summary_Table.png", dpi=300, bbox_inches='tight')

# ------------------ 5.2 Table II ------------------
def split_text_by_commas(text, words_per_line=3):
    if text == "-": return "-"
    parts = [p.strip() for p in text.split(',')]
    return "\n".join([", ".join(parts[i:i+words_per_line]) for i in range(0, len(parts), words_per_line)])

rl_rows, max_lines = [], [1, 1, 1, 1]
for idx, ma in enumerate(["10MA", "21MA", "50MA", "200MA"]):
    rec_wrapped = split_text_by_commas(", ".join(reclaimed_lost_data[ma]["reclaimed"]) if reclaimed_lost_data[ma]["reclaimed"] else "-", 3)
    lst_wrapped = split_text_by_commas(", ".join(reclaimed_lost_data[ma]["lost"]) if reclaimed_lost_data[ma]["lost"] else "-", 3)
    rl_rows.append([ma, rec_wrapped, lst_wrapped])
    max_lines[idx] = max(1, rec_wrapped.count('\n') + 1, lst_wrapped.count('\n') + 1)

total_slots = sum(max_lines) + 1.5
fig_table2 = plt.figure(figsize=(14, max(6, sum(max_lines) * 0.6)), facecolor='#111111')
fig_table2.text(0.5, 0.95, "II. MOVING AVERAGE CROSSOVER MATRIX (RECLAIMED / LOST)", color='#7EE787', fontsize=14, ha='center', weight='bold')
ax_t2 = fig_table2.add_axes([0.05, 0.05, 0.90, 0.85])
ax_t2.axis('off')
table_rl = ax_t2.table(cellText=rl_rows, colLabels=["MA STAGE", "▲ RECLAIMED (BETTER THAN YESTERDAY)", "▼ LOST (WORSE THAN YESTERDAY)"], colWidths=[0.12, 0.44, 0.44], loc='center', cellLoc='left')
table_rl.auto_set_font_size(False)
table_rl.set_fontsize(9)
for (r, c), cell in table_rl.get_celld().items():
    cell.set_edgecolor('#333333')
    if r == 0:
        cell.set_text_props(color='#E0E0E0', fontweight='bold', horizontalalignment='center')
        cell.set_facecolor('#222222')
        cell.set_height(1.5 / total_slots)
    else:
        cell.set_facecolor('#181818')
        cell.set_height(max_lines[r-1] / total_slots)
        if c == 0: cell.set_text_props(color='#FFA657', fontweight='bold', horizontalalignment='center', verticalalignment='center')
        elif c in [1, 2]:
            text_val = cell.get_text().get_text().replace('\n', ', ')
            first_basket = [b.strip() for b in text_val.split(',') if b.strip() != '-']
            txt_color = basket_color_map.get(first_basket[0], '#888888') if first_basket else '#888888'
            cell.set_text_props(color=txt_color, fontweight='bold', horizontalalignment='left', verticalalignment='center')
fig_table2.savefig(f"{output_dir}/Reclaimed_Lost_Matrix.png", dpi=300, bbox_inches='tight')

# ------------------ 5.3 Table III ------------------
fig_table3 = plt.figure(figsize=(11, 26), facecolor='#111111')
fig_table3.text(0.5, 0.985, "III. INDIVIDUAL BASKETS CORE QUANT MONITOR", color='#FFFFFF', fontsize=16, ha='center', weight='bold')
ax_t3 = fig_table3.add_axes([0.05, 0.01, 0.90, 0.95])
ax_t3.axis('off')
col_headers = ["Basket Name", "3D", "2D", "1D", "A/D", "10MA", "21MA", "50MA", "200MA"]
t_all = ax_t3.table(cellText=summary_data, colLabels=col_headers, colWidths=[0.28] + [0.06]*8, loc='upper center', cellLoc='center')
t_all.auto_set_font_size(False)
t_all.set_fontsize(10)
h_ratio = 1.0 / (len(summary_data) + 1)
for (r, c), cell in t_all.get_celld().items():
    cell.set_edgecolor('#333333')
    cell.set_height(h_ratio * 0.96)
    if r == 0:
        cell.set_text_props(color='white', fontweight='bold')
        cell.set_facecolor('#222222')
    else:
        cell.set_text_props(color='#E0E0E0')
        cell.set_facecolor('#181818')
        if c == 0: cell.set_text_props(horizontalalignment='left')
        m, p, chg = summary_colors[r-1], prev_summary_data[r-1], False
        if c == 1: cell.set_text_props(color=m["bc_3d"], fontsize=13, fontweight='bold')
        elif c == 2: cell.set_text_props(color=m["bc_2d"], fontsize=13, fontweight='bold')
        elif c == 3:
            cell.set_text_props(color=m["bc_1d"], fontsize=13, fontweight='bold')
            if m["bc_1d"] != p["1D"]: chg = True
        elif c == 4:
            cell.set_text_props(color=m["ad_bg"], fontsize=13, fontweight='bold')
            if m["ad_bg"] != p["A/D"]: chg = True
        elif c in [5, 6, 7, 8]:
            v = cell.get_text().get_text()
            cell.set_text_props(color='#00FF00' if "▲" in v else '#FF3333', fontsize=11, fontweight='bold')
            if v != p[{5:"10MA", 6:"21MA", 7:"50MA", 8:"200MA"}[c]]: chg = True
        if chg: cell.set_facecolor((1.0, 0.65, 0.4, 0.4))
fig_table3.savefig(f"{output_dir}/Summary_Table_All.png", dpi=300, bbox_inches='tight')
# Appended to the PDF after the 86 basket pages (originally PNG-only).
summary_figs = [fig_table1, fig_table2, fig_table3, fig_table4]

print("📸 【第五階段】批次生成 86 張獨立板塊 K 線圖...")
for item in ([] if os.environ.get("SKIP_PNG") else rendered_plots_data):
    safe_name = re.sub(r'[^a-zA-Z0-9_\-]', '', re.sub(r'\s+', '_', item["name"].replace('.', '_').replace('/', '_')))
    fig = plt.figure(figsize=(15, 11), facecolor='#111111')
    gs = fig.add_gridspec(4, 1, height_ratios=[4.6, 0.4, 1.3, 2.5], hspace=0.06, top=0.92, bottom=0.06, left=0.06, right=0.94)
    draw_base_subplots(fig, gs, item, is_pdf=False)
    fig.savefig(f"{output_dir}/{safe_name or 'b_'}.png", dpi=250, bbox_inches='tight')
    plt.close(fig)

print("🚀 【第六階段】執行雙板塊分頁合併，編譯 PDF 報告...")
if rendered_plots_data:
    with PdfPages(output_pdf) as pdf:
        for i in range(0, len(rendered_plots_data), 2):
            fig_pdf = plt.figure(figsize=(16, 24), facecolor='#111111')
            outer_gs = fig_pdf.add_gridspec(2, 1, hspace=0.18, top=0.96, bottom=0.04, left=0.06, right=0.94)
            for idx, item in enumerate(rendered_plots_data[i:i+2]):
                draw_base_subplots(fig_pdf, outer_gs[idx].subgridspec(4, 1, height_ratios=[4.6, 0.4, 1.3, 2.5], hspace=0.06), item, is_pdf=True)
            pdf.savefig(fig_pdf, dpi=200, bbox_inches='tight')
            plt.close(fig_pdf)
        for fig_sum in summary_figs:
            pdf.savefig(fig_sum, dpi=200, bbox_inches='tight')
            plt.close(fig_sum)
print("✨ 【全任務完璧完成！】")