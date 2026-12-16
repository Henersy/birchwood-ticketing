using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Birchwood.HelpDesk.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ItPersonnelChangeForm : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.InsertData(
                table: "ServiceRequestTypes",
                columns: new[] { "Id", "CategoryId", "DefaultImpact", "Description", "FieldsJson", "FulfilmentNote", "Icon", "IsActive", "Key", "Name", "SortOrder" },
                values: new object[] { 13, 6, 5, "New hire, position change, location change or termination. Fill in the form, or attach a scan or photo of the signed paper form.", "[{\"key\":\"changeType\",\"label\":\"Type of change\",\"type\":\"select\",\"required\":true,\"options\":[\"New hire\",\"Position change\",\"Location change\",\"Termination\"]},{\"key\":\"effectiveDate\",\"label\":\"Effective date of change\",\"type\":\"date\",\"required\":true},{\"key\":\"employeeName\",\"label\":\"Employee name\",\"type\":\"text\",\"required\":true},{\"key\":\"department\",\"label\":\"Department / position\",\"type\":\"text\",\"required\":false},{\"key\":\"division\",\"label\":\"Division / location\",\"type\":\"select\",\"required\":false,\"options\":[\"Columbus\",\"Norcross\",\"Kenosha\"]},{\"key\":\"terminationDate\",\"label\":\"Termination: access ends on\",\"type\":\"date\",\"required\":false,\"help\":\"Terminations only.\"},{\"key\":\"copyFrom\",\"label\":\"Existing or past employee to duplicate\",\"type\":\"text\",\"required\":false,\"help\":\"New hire or position change only. Name, and their department and location if different.\"},{\"key\":\"computer\",\"label\":\"Computer needs\",\"type\":\"select\",\"required\":false,\"options\":[\"Existing computer\",\"New desktop\",\"New laptop\",\"No computer needed\"]},{\"key\":\"existingComputer\",\"label\":\"Existing computer (shared or previous user)\",\"type\":\"text\",\"required\":false},{\"key\":\"phone\",\"label\":\"Telephone needs\",\"type\":\"select\",\"required\":false,\"options\":[\"None\",\"Existing phone\",\"New desk phone\",\"New PTT / cell / smartphone\",\"Existing radio or cell phone\",\"Voice mail only\"],\"help\":\"New devices can take up to 20 days.\"},{\"key\":\"extension\",\"label\":\"Phone extension or radio / cell number\",\"type\":\"text\",\"required\":false},{\"key\":\"software\",\"label\":\"Software needed\",\"type\":\"multi\",\"required\":false,\"options\":[\"Microsoft Office\",\"VPN\",\"ERP\",\"Timekeeping\",\"Quality system\",\"Maintenance system (EAM)\",\"Other (list below)\"],\"help\":\"Check all that apply.\"},{\"key\":\"softwareOther\",\"label\":\"Other software, or EAM license type\",\"type\":\"text\",\"required\":false},{\"key\":\"hrManager\",\"label\":\"Human resources manager\",\"type\":\"text\",\"required\":false},{\"key\":\"supervisor\",\"label\":\"Supervisor\",\"type\":\"text\",\"required\":false}]", "Account creation and changes take 5 to 10 days to complete; new phones up to 20 days. Attach the signed form if you have it. IT checks it and makes every change by hand. The help desk never changes accounts or devices on its own.", "clipboard-list", true, "it-change-form", "IT Personnel Change Form", 5 });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DeleteData(
                table: "ServiceRequestTypes",
                keyColumn: "Id",
                keyValue: 13);
        }
    }
}
